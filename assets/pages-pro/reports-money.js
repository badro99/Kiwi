/* Rapports › Résumé · « Où est votre argent » (Athletica Wear, 15 déc. 2026).
 *
 * Deux graphes en flux, aux couleurs de Kiwi : à gauche ce qui entre (atlas)
 * et ce qui sort (encre douce), chaque ruban de la largeur de son montant ;
 * à droite ce qui reste.
 *   1. Où est passé l'argent des ventes : ventes − marchandise vendue − stock
 *      acheté encore en magasin − chaque catégorie de dépenses = argent restant.
 *   2. Valeur de votre commerce : argent restant + stock au prix d'achat + ce
 *      qu'on vous doit. Seulement quand la période part de l'ouverture.
 *
 * Les chiffres viennent du serveur (functions/api/_reports-money.js), patron
 * seul. Ce fichier ne calcule rien : il dessine et il explique. */
(function () {
  'use strict';
  const V = () => window.KiwiReportViews;
  const L = (fr, en, ar) => V().L(fr, en, ar);
  const esc = (s) => V().esc(s);
  const mad = (c) => V().mad0(c);

  const CAT = {
    meat: ['Viande', 'Meat', 'اللحم'], produce: ['Fruits et légumes', 'Fruit and veg', 'الخضرة والفواكه'],
    grocery: ['Épicerie', 'Groceries', 'البقالة'], drinks: ['Boissons', 'Drinks', 'المشروبات'],
    hygiene: ['Hygiène et nettoyage', 'Cleaning and hygiene', 'النظافة'], packaging: ['Emballages', 'Packaging', 'التغليف'],
    supplier: ['Fournisseurs', 'Suppliers', 'المورّدين'], energy: ['Énergie et gaz', 'Energy and gas', 'الضو والبوطة'],
    rent: ['Loyer', 'Rent', 'الكراء'], repairs: ['Réparations', 'Repairs', 'الإصلاحات'],
    transport: ['Transport et livraison', 'Transport and delivery', 'النقل والتوصيل'], staff: ['Personnel et avances', 'Staff and advances', 'الخدّامة والتسبيقات'],
    marketing: ['Publicité', 'Advertising', 'الإشهار'], social: ['Réseaux sociaux', 'Social media', 'مواقع التواصل'],
    equipment: ['Matériel', 'Equipment', 'المعدات'], taxes: ['Taxes', 'Taxes', 'الضرائب'], other: ['Divers', 'Other', 'متفرقات'],
  };
  const catName = (k) => { const t = CAT[k] || CAT.other; return L(t[0], t[1], t[2]); };

  const CSS = `
.mn-card{display:grid;gap:12px}
.mn-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 16px}
.mn-head h3{margin:0}
.mn-head b{font-size:22px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.mn-head b.neg{color:var(--danger,#B3261E)}
.mn-svg{width:100%;height:auto;display:block;overflow:visible}
.mn-svg text{font:inherit;font-size:12px;fill:var(--n-700,#3a4440)}
.mn-svg .lbl{font-weight:500}
.mn-svg .v{font-variant-numeric:tabular-nums;font-weight:600}
.mn-svg .v.in{fill:var(--atlas,#0B6E4F)}
.mn-svg .v.out{fill:var(--n-500,#6F6C65)}
.mn-svg .end{font-size:13px;font-weight:600;fill:var(--ink,#0A0F0D)}
.mn-svg .endv{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;fill:var(--ink,#0A0F0D)}
.mn-svg .bar.in{fill:var(--atlas,#0B6E4F)}
.mn-svg .bar.out{fill:var(--n-400,#9C988F)}
.mn-svg .bar.res{fill:var(--atlas,#0B6E4F)}
.mn-svg .bar.res.neg{fill:var(--danger,#B3261E)}
.mn-svg .rib{transition:opacity .15s}
.mn-svg .rib.in{fill:var(--atlas,#0B6E4F);opacity:.26}
.mn-svg .rib.out{fill:var(--n-400,#9C988F);opacity:.22}
.mn-svg g.node:hover .rib{opacity:.45}
.mn-facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.mn-facts div{border-radius:12px;background:var(--n-100,rgba(10,15,13,.05));padding:10px 12px;display:grid;gap:2px}
.mn-facts span{font-size:12px;color:var(--n-500,#6F6C65)}
.mn-facts b{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
html[data-theme="dark"] .mn-svg text{fill:rgba(255,255,255,.78)}
html[data-theme="dark"] .mn-svg .end,html[data-theme="dark"] .mn-svg .endv{fill:#fff}
html[data-theme="dark"] .mn-svg .v.in{fill:var(--mint,#7DF2B0)}
html[data-theme="dark"] .mn-svg .rib.in{fill:var(--mint,#7DF2B0);opacity:.2}
html[data-theme="dark"] .mn-svg .bar.in,html[data-theme="dark"] .mn-svg .bar.res:not(.neg){fill:var(--mint,#7DF2B0)}
html[data-theme="dark"] .mn-facts div{background:rgba(255,255,255,.06)}
`;
  function css() {
    if (document.getElementById('mn-css')) return;
    const s = document.createElement('style');
    s.id = 'mn-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* Un libellé trop long passe à la ligne, mot par mot, trois lignes au plus. */
  function lines(text, max) {
    const out = [];
    for (const w of String(text).split(' ')) {
      const last = out.length - 1;
      if (last >= 0 && (out[last] + ' ' + w).length <= max) out[last] += ' ' + w;
      else out.push(w);
    }
    return out.length > 3 ? out.slice(0, 2).concat(out.slice(2).join(' ')) : out;
  }

  /* nodes : [{ label, cents }] (négatif = sortie) ; end : { label, cents }. */
  function flow(nodes, end, aria) {
    const list = nodes.filter((n) => n && Math.round(n.cents) !== 0);
    if (!list.length) return '';
    const Wd = Math.max(340, Math.min(760, (document.querySelector('[data-rp-page]') || document.body).clientWidth - 40 || 720));
    const narrow = Wd < 520;
    const labelW = narrow ? 104 : 168, barW = 10, x0 = labelW + 8, x1 = Wd - (narrow ? 112 : 170), endW = 12;
    const max = narrow ? 15 : 24, gap = 10, pad = 8;
    /* Chaque ligne garde la place de son libellé (une ou deux lignes) ; la
       barre et le ruban restent à l'échelle de son montant. */
    const labs = list.map((n) => lines(n.label, max));
    const slots = labs.map((l) => l.length * 14 + 10);
    const sum = list.reduce((t, n) => t + Math.abs(n.cents), 0) || 1;
    const plot = Math.max(150, list.length * 34);
    const hh = list.map((n) => Math.max(3, (Math.abs(n.cents) / sum) * plot));
    const rows = hh.map((h, i) => Math.max(h, slots[i]));
    const H = pad * 2 + rows.reduce((t, r) => t + r, 0) + gap * (list.length - 1);
    let y = pad;
    const total = hh.reduce((t, h) => t + h, 0);
    let ry = (H - total) / 2;
    const xm = (x0 + barW + x1) / 2;
    const parts = list.map((n, i) => {
      const h = hh[i], kind = n.cents > 0 ? 'in' : 'out';
      const top = y + (rows[i] - h) / 2, mid = top + h / 2;
      y += rows[i] + gap;
      const rTop = ry;
      ry += h;
      const a = x0 + barW;
      const rib = `<path class="rib ${kind}" d="M${a},${top} C${xm},${top} ${xm},${rTop} ${x1},${rTop} L${x1},${rTop + h} C${xm},${rTop + h} ${xm},${top + h} ${a},${top + h} Z"/>`;
      const lab = labs[i];
      const ly = mid - (lab.length - 1) * 7 + 4;
      const label = `<text class="lbl" x="${labelW}" y="${ly}" text-anchor="end">${lab.map((t, j) => `<tspan x="${labelW}" dy="${j ? 14 : 0}">${esc(t)}</tspan>`).join('')}</text>`;
      const value = `<text class="v ${kind}" x="${a + 6}" y="${mid + 4}">${esc((n.cents < 0 ? '−' : '+') + mad(Math.abs(n.cents)))}</text>`;
      return `<g class="node"><title>${esc(n.label)} : ${esc(mad(n.cents))}</title>${rib}<rect class="bar ${kind}" x="${x0}" y="${top}" width="${barW}" height="${h}" rx="2"/>${label}${value}</g>`;
    }).join('');
    const eTop = (H - total) / 2, eMid = eTop + total / 2;
    const endLab = lines(end.label, narrow ? 11 : 20);
    const endTxt = `<text class="end" x="${x1 + endW + 8}" y="${eMid - (endLab.length - 1) * 8 - 4}">${endLab.map((t, j) => `<tspan x="${x1 + endW + 8}" dy="${j ? 15 : 0}">${esc(t)}</tspan>`).join('')}</text>
      <text class="endv" x="${x1 + endW + 8}" y="${eMid + (endLab.length - 1) * 8 + 16}">${esc(end.cents < 0 ? '−' + mad(-end.cents) : mad(end.cents))}</text>`;
    return `<svg class="mn-svg" dir="ltr" viewBox="0 0 ${Wd} ${H}" role="img" aria-label="${esc(aria)}">${parts}
      <rect class="bar res${end.cents < 0 ? ' neg' : ''}" x="${x1}" y="${eTop}" width="${endW}" height="${total}" rx="3"><title>${esc(end.label)} : ${esc(mad(end.cents))}</title></rect>${endTxt}</svg>`;
  }

  const fact = (label, v) => `<div><span>${esc(label)}</span><b>${esc(v)}</b></div>`;
  const note = (t) => `<p class="rp-note">${esc(t)}</p>`;

  function render(d) {
    const m = d && d.money;
    if (!d || !d.showCost || !m) return '';
    css();
    if (m.goodsSold == null) {
      return `<section class="rp-card mn-card"><h3>${esc(L('Où est votre argent', 'Where your money is', 'فين مشات فلوسك'))}</h3>
        ${note(L('Renseignez le prix d’achat de vos produits (Inventaire produits) : Kiwi pourra dire combien la marchandise vous a coûté, ce qui dort dans le stock et ce qu’il vous reste.',
          'Enter your products’ purchase prices (Product inventory): Kiwi can then tell what your goods cost, what sits in stock and what you have left.',
          'دخّل ثمن الشراء ديال السلع ديالك (المخزون) : Kiwi غادي يقول ليك شحال كلفاتك السلعة، شحال ناعسة فالمخزون وشحال بقا ليك.'))}</section>`;
    }

    /* 1. Où est passé l'argent des ventes. */
    const exp = m.expenses || [];
    const top = exp.slice(0, 4), rest = exp.slice(4).reduce((t, x) => t + x.cents, 0);
    const out = [
      { label: L('Ventes encaissées', 'Sales collected', 'المبيعات المقبوضة'), cents: m.sales },
      { label: L('Marchandise vendue, au prix d’achat', 'Goods sold, at purchase price', 'السلعة المبيوعة بثمن الشراء'), cents: -m.goodsSold },
      { label: L('Stock acheté, encore en magasin', 'Stock bought, still in the shop', 'سلعة مشرية باقية فالمحل'), cents: -(m.stockBought || 0) },
    ].concat(top.map((x) => ({ label: L('Dépenses · ', 'Expenses · ', 'المصاريف · ') + catName(x.cat), cents: -x.cents })))
      .concat(rest ? [{ label: L('Autres dépenses', 'Other expenses', 'مصاريف أخرى'), cents: -rest }] : []);
    const left = L('Argent restant', 'Money left', 'الفلوس اللي بقات');
    const flowSvg = flow(out, { label: left, cents: m.cash }, L('Où est passé l’argent des ventes', 'Where the sales money went', 'فين مشات فلوس المبيعات'));
    const basis = m.basis === 'since-opening'
      ? L('La période part de votre première vente : tout le stock d’aujourd’hui a été acheté pendant cette période.',
        'This period starts at your first sale: all of today’s stock was bought during it.',
        'هاد الفترة كتبدا من أول بيعة : كل السلعة اللي فالمخزون اليوم تشرات فهاد الفترة.')
      : L('Sur cette période, Kiwi compte que vous avez racheté ce que vous avez vendu. Pour voir l’argent placé dans le stock et la valeur de votre commerce, choisissez une période qui part de votre première vente, par exemple Année.',
        'For this period, Kiwi counts that you bought back what you sold. To see the money put into stock and the value of your shop, pick a period that starts at your first sale, for example Year.',
        'فهاد الفترة، Kiwi كيحسب بلي عاودتي شريتي داكشي اللي بعتي. باش تشوف الفلوس اللي فالمخزون وقيمة المحل، ختار فترة كتبدا من أول بيعة، بحال العام.');
    const card1 = `<section class="rp-card mn-card">
      <div class="mn-head"><h3>${esc(L('Où est passé l’argent des ventes', 'Where the sales money went', 'فين مشات فلوس المبيعات'))}</h3><b class="${m.cash < 0 ? 'neg' : ''}">${esc(left)} : ${esc(m.cash < 0 ? '−' + mad(-m.cash) : mad(m.cash))}</b></div>
      ${flowSvg}
      <div class="mn-facts">${fact(L('Achats de marchandise', 'Stock purchases', 'شراء السلعة'), mad(m.purchases))}${fact(L('Dépenses', 'Expenses', 'المصاريف'), mad(m.expensesTotal))}${fact(L('Ventes encaissées', 'Sales collected', 'المبيعات المقبوضة'), mad(m.sales))}</div>
      ${note(basis)}
      ${note(L('Les achats de marchandise sont calculés avec vos prix d’achat. Votre fond de caisse de départ et l’argent que vous avez apporté ne sont pas comptés : Kiwi ne les connaît pas.',
        'Stock purchases are worked out from your purchase prices. Your starting float and any money you put in yourself are not counted: Kiwi does not know them.',
        'شراء السلعة محسوب بثمن الشراء ديالك. الفلوس اللي بديتي بيها والفلوس اللي زدتي من جيبك ما محسوبينش : Kiwi ما كيعرفهومش.'))}
    </section>`;

    /* 2. Valeur de votre commerce. */
    const st = m.stock || { cents: 0, units: 0, unpriced: 0 }, owed = m.owed || { cents: 0 };
    const stockFact = fact(L('Stock au prix d’achat', 'Stock at purchase price', 'المخزون بثمن الشراء'), mad(st.cents) + (st.units ? ' · ' + V().L(`${st.units} pièces`, `${st.units} pieces`, `${st.units} قطعة`) : ''));
    const owedFact = fact(L('On vous doit', 'Owed to you', 'الكريدي اللي عند الناس'), mad(owed.cents));
    const unpriced = st.unpriced ? note(L(`${st.unpriced} pièce(s) en stock sans prix d’achat ne sont pas comptées.`, `${st.unpriced} piece(s) in stock without a purchase price are not counted.`, `${st.unpriced} قطعة فالمخزون بلا ثمن الشراء ما محسوباش.`)) : '';
    const owedNote = note(L('« On vous doit » : les livraisons que le transporteur n’a pas encore payées et les chèques reçus pas encore encaissés.',
      '“Owed to you”: deliveries the carrier has not paid yet and cheques received but not yet cashed.',
      '« الكريدي » : التوصيلات اللي باقي ما خلصهاش الموزع والشيكات اللي باقي ما تخلصوش.'));
    let card2;
    if (m.value == null) {
      card2 = `<section class="rp-card mn-card"><h3>${esc(L('Valeur de votre commerce', 'Value of your shop', 'قيمة المحل ديالك'))}</h3>
        <div class="mn-facts">${stockFact}${owedFact}</div>${unpriced}
        ${note(L('La valeur se lit depuis votre première vente. Choisissez une période qui en part, par exemple Année.',
          'The value is read from your first sale. Pick a period that starts there, for example Year.',
          'القيمة كتقرا من أول بيعة. ختار فترة كتبدا منها، بحال العام.'))}${owedNote}</section>`;
    } else {
      const value = L('Valeur de votre commerce', 'Value of your shop', 'قيمة المحل ديالك');
      const svg = flow([
        { label: left, cents: m.cash },
        { label: L('Stock au prix d’achat', 'Stock at purchase price', 'المخزون بثمن الشراء'), cents: st.cents },
        { label: L('On vous doit', 'Owed to you', 'الكريدي اللي عند الناس'), cents: owed.cents },
      ], { label: value, cents: m.value }, value);
      card2 = `<section class="rp-card mn-card">
        <div class="mn-head"><h3>${esc(value)}</h3><b class="${m.value < 0 ? 'neg' : ''}">${esc(m.value < 0 ? '−' + mad(-m.value) : mad(m.value))}</b></div>
        ${svg}
        <div class="mn-facts">${fact(left, m.cash < 0 ? '−' + mad(-m.cash) : mad(m.cash))}${stockFact}${owedFact}</div>
        ${unpriced}${m.cash < 0 ? note(L('L’argent restant est négatif : les achats et les dépenses ont dépassé les ventes, la différence est venue de votre poche ou d’un fournisseur pas encore payé.',
          'Money left is negative: purchases and expenses went past sales, the gap came from your own pocket or a supplier not paid yet.',
          'الفلوس اللي بقات تحت الصفر : الشرا والمصاريف فاتو المبيعات، الفرق جا من جيبك ولا من مورّد باقي ما تخلص.')) : ''}${owedNote}</section>`;
    }
    return card1 + card2;
  }

  window.KiwiReportMoney = { render, flow };
})();
