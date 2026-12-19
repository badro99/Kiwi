/* Rapports › Résumé · « Où est votre argent » (Athletica Wear, 15 déc. 2026).
 *
 * Deux graphes en flux, aux couleurs de Kiwi : à gauche, seul, l'argent qui
 * entre (atlas) ; à droite, où il va, chaque ruban à la largeur de son montant
 * (encre douce pour ce qui sort, atlas pour ce qui reste).
 *   1. Où est passé l'argent des ventes : ventes → marchandise vendue, stock
 *      acheté encore en magasin, chaque catégorie de dépenses, argent restant.
 *   2. Valeur de votre commerce → argent restant, stock au prix d'achat, ce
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
.mn-head b{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.mn-head b.neg{color:var(--danger,#B3261E)}
.mn-svg{display:block;width:100%;height:auto;margin:0 auto}
.mn-svg.wide{max-width:720px}.mn-svg.narrow{display:none;max-width:360px}
@media (max-width:640px){.mn-svg.wide{display:none}.mn-svg.narrow{display:block}}
.mn-svg text{font-family:inherit;font-size:12px;fill:var(--n-700,#3a4440)}
.mn-svg .v{font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;fill:var(--ink,#0A0F0D)}
.mn-svg .v.out{fill:var(--n-500,#6F6C65)}
.mn-svg .v.keep{fill:var(--atlas,#0B6E4F)}
.mn-svg .v.deficit{fill:var(--danger,#B3261E)}
.mn-svg .bar{fill:var(--atlas,#0B6E4F)}
.mn-svg .bar.out{fill:var(--n-400,#9C988F)}
.mn-svg .bar.stock{opacity:.62}.mn-svg .bar.owed{opacity:.38}
.mn-svg .bar.deficit{fill:var(--danger,#B3261E)}
.mn-svg .src{fill:var(--atlas,#0B6E4F);opacity:.2}
.mn-svg .src.deficit{fill:var(--danger,#B3261E);opacity:.18}
.mn-svg text.on{fill:var(--ink,#0A0F0D)}
.mn-svg text.deficit{fill:var(--danger,#B3261E)}
.mn-svg .sv{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums;fill:var(--atlas,#0B6E4F)}
.mn-svg .sv.deficit{fill:var(--danger,#B3261E)}
.mn-svg .rib{fill:var(--atlas,#0B6E4F);opacity:.22;transition:opacity .15s}
.mn-svg .rib.out{fill:var(--n-400,#9C988F);opacity:.24}
.mn-svg .rib.stock{opacity:.16}.mn-svg .rib.owed{opacity:.1}
.mn-svg .rib:hover{opacity:.42}
.mn-facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.mn-facts div{border-radius:12px;background:var(--n-100,rgba(10,15,13,.05));padding:10px 12px;display:grid;gap:2px}
.mn-facts span{font-size:12px;color:var(--n-500,#6F6C65)}
.mn-facts b{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
html[data-theme="dark"] .mn-svg text{fill:rgba(255,255,255,.72)}
html[data-theme="dark"] .mn-svg .v{fill:#fff}
html[data-theme="dark"] .mn-svg .v.out{fill:rgba(255,255,255,.6)}
html[data-theme="dark"] .mn-svg .v.keep,html[data-theme="dark"] .mn-svg .sv:not(.deficit){fill:var(--mint,#7DF2B0)}
html[data-theme="dark"] .mn-svg text.on:not(.deficit){fill:#fff}
html[data-theme="dark"] .mn-svg .src:not(.deficit){fill:var(--mint,#7DF2B0);opacity:.14}
html[data-theme="dark"] .mn-svg .bar:not(.out):not(.deficit),html[data-theme="dark"] .mn-svg .rib:not(.out){fill:var(--mint,#7DF2B0)}
html[data-theme="dark"] .mn-facts div{background:rgba(255,255,255,.06)}
`;
  function css() {
    if (document.getElementById('mn-css')) return;
    const s = document.createElement('style');
    s.id = 'mn-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* Un libellé trop long passe à la ligne, mot par mot, deux lignes au plus. */
  function lines(text, max) {
    const out = [];
    for (const w of String(text).split(' ')) {
      const last = out.length - 1;
      if (last >= 0 && (out[last] + ' ' + w).length <= max) out[last] += ' ' + w;
      else out.push(w);
    }
    return out.length > 2 ? [out[0], out.slice(1).join(' ')] : out;
  }
  const signed = (c, plus) => (c < 0 ? '−' + mad(-c) : (plus ? '+' : '') + mad(c));

  /* Un diagramme en flux à deux colonnes : à gauche ce qui entre (une seule
     source d'habitude), à droite où ça va. Chaque ruban a la largeur de son
     montant. Taille fixe en pixels, jamais mesurée dans la page (la mesure
     tombait sur une page pas encore affichée et le graphe sortait trois fois
     trop grand) : une version large, une version téléphone, la feuille de
     style choisit. */
  function split(sources, sinks, aria, narrow) {
    const src = sources.filter((n) => n.cents > 0), dst = sinks.filter((n) => n.cents > 0);
    const T = src.reduce((t, n) => t + n.cents, 0);
    if (!T || !dst.length) return '';
    const W = narrow ? 360 : 720, pad = 6, gap = 6, P = narrow ? 200 : 210;
    const lw = narrow ? 104 : 200, sx = lw, bw = 12, dx = narrow ? 200 : 430, tx = dx + bw + 10;
    const wrapL = narrow ? 12 : 26, wrapR = narrow ? 20 : 34;
    const dl = dst.map((n) => lines(n.label, wrapR));
    const dh = dst.map((n) => Math.max(2, (n.cents / T) * P));
    const slot = dst.map((n, i) => Math.max(dh[i], dl[i].length * 14 + 16));
    const sinkH = slot.reduce((t, x) => t + x, 0) + gap * (dst.length - 1);
    const sh = src.map((n) => Math.max(2, (n.cents / T) * P));
    /* Plusieurs sources (les ventes, l'argent apporté, un prêt) : elles se
       versent dans UNE barre, la caisse du commerce, et c'est elle qui paie
       la marchandise, les dépenses et ce qui reste. On ne sait pas quel
       dirham a payé quoi, le graphe ne le prétend pas (le patron, 15 déc.). */
    const pooled = src.length > 1, gapL = pooled ? 14 : gap;
    const shSum = sh.reduce((t, x) => t + x, 0);
    const srcH = shSum + gapL * (src.length - 1);
    const flare = narrow ? 8 : 14, foot = src.length > 1 ? 60 : 0;
    const H = Math.ceil(Math.max(sinkH, srcH + 2 * flare + 30 + foot) + pad * 2);
    let y = (H - srcH - foot) / 2;
    const sTop = sh.map((h) => { const t = y; y += h + gapL; return t; });
    /* La barre de la caisse : un peu plus à droite, les sources s'y rejoignent. */
    const bx = pooled ? sx + (narrow ? 26 : 50) : sx, xa = pooled ? bx - (narrow ? 40 : 64) : sx;
    const barTop = sTop[0] + (srcH - shSum) / 2;
    let py = barTop;
    const pTop = sh.map((h) => { const t = py; py += h; return t; });
    const from = pooled ? [{ label: '', cents: T }] : src, fromTop = pooled ? [barTop] : sTop;
    y = (H - sinkH) / 2;
    const dTop = dst.map((n, i) => { const t = y + (slot[i] - dh[i]) / 2; y += slot[i] + gap; return t; });
    /* Les rubans : on vide les sources dans l'ordre, dans les destinations dans l'ordre. */
    const ribs = [];
    const sOff = from.map(() => 0), dOff = dh.map(() => 0), sLeft = from.map((n) => n.cents), dLeft = dst.map((n) => n.cents);
    for (let i = 0, j = 0; i < from.length && j < dst.length;) {
      const a = Math.min(sLeft[i], dLeft[j]);
      const h = (a / T) * P;
      const y0 = fromTop[i] + sOff[i], y1 = dTop[j] + dOff[j], x0 = bx + bw, x1 = dx, xm = (x0 + x1) / 2;
      const cls = dst[j].cls || 'out';
      const tip = pooled ? `${esc(dst[j].label)} : ${esc(mad(a))}` : `${esc(from[i].label)} → ${esc(dst[j].label)} : ${esc(mad(a))}`;
      ribs.push(`<path class="rib ${cls}" d="M${x0},${y0} C${xm},${y0} ${xm},${y1} ${x1},${y1} L${x1},${y1 + h} C${xm},${y1 + h} ${xm},${y0 + h} ${x0},${y0 + h} Z"><title>${tip}</title></path>`);
      sOff[i] += h; dOff[j] += h; sLeft[i] -= a; dLeft[j] -= a;
      if (sLeft[i] <= 0) i++;
      if (dLeft[j] <= 0) j++;
    }
    /* L'argent qui entre arrive lui aussi en flux, depuis le bord gauche :
       un ruban clair, un peu plus large au bord, qui se resserre sur la barre,
       son nom et son montant écrits dessus. Trop fin pour le texte (un petit
       manque), le texte passe juste dessous. */
    const left = src.map((n, i) => {
      /* Plusieurs sources : le faisceau ne s'évase que sur ses bords
         extérieurs (le haut de la première, le bas de la dernière), sinon
         l'évasement d'une source mord sur celle d'en dessous. */
      const lab = lines(n.label, wrapL), y0 = sTop[i], h = sh[i], x1 = xa, xm = (4 + x1) / 2, cx = (4 + xa) / 2;
      const ft = i === 0 ? flare : 0, fb = i === src.length - 1 ? flare : 0;
      /* Rejoindre la caisse : du bout droit de la source à sa place dans la barre. */
      const p0 = pTop[i], xj = (xa + bx) / 2;
      const join = pooled ? [`M${bx},${p0} C${xj},${p0} ${xj},${y0} ${x1},${y0}`, `C${xj},${y0 + h} ${xj},${p0 + h} ${bx},${p0 + h} Z`] : [`M${x1},${y0}`, 'Z'];
      const inside = h >= lab.length * 15 + 24;
      const top = inside ? y0 + h / 2 - ((lab.length + 1) * 15) / 2 + 11 : y0 + h + 14;
      const cls = n.cls || 'in';
      return `<path class="src ${cls}" d="${join[0]} C${xm},${y0} ${xm},${y0 - ft} 4,${y0 - ft} V${y0 + h + fb} C${xm},${y0 + h + fb} ${xm},${y0 + h} ${x1},${y0 + h} ${join[1]}"><title>${esc(n.label)} : ${esc(mad(n.cents))}</title></path>
        <rect class="bar ${cls}" x="${bx}" y="${pooled ? p0 : y0}" width="${bw}" height="${h}"/>
        <text class="on ${cls}" x="${cx}" y="${top}" text-anchor="middle">${lab.map((t, k) => `<tspan x="${cx}" dy="${k ? 15 : 0}">${esc(t)}</tspan>`).join('')}<tspan class="sv ${cls}" x="${cx}" dy="18">${esc(signed(n.cents))}</tspan></text>`;
    }).join('');
    const right = dst.map((n, i) => {
      const lab = dl[i], mid = dTop[i] + dh[i] / 2, top = mid - ((lab.length + 1) * 14) / 2 + 10;
      return `<rect class="bar ${n.cls || 'out'}" x="${dx}" y="${dTop[i]}" width="${bw}" height="${dh[i]}" rx="2"><title>${esc(n.label)} : ${esc(mad(n.cents))}</title></rect>
        <text x="${tx}" y="${top}">${lab.map((t, k) => `<tspan x="${tx}" dy="${k ? 14 : 0}">${esc(t)}</tspan>`).join('')}<tspan class="v ${n.cls || 'out'}" x="${tx}" dy="15">${esc(n.sign ? signed(n.sign * n.cents, n.sign > 0) : mad(n.cents))}</tspan></text>`;
    }).join('');
    return `<svg class="mn-svg ${narrow ? 'narrow' : 'wide'}" dir="ltr" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${ribs.join('')}${left}${right}</svg>`;
  }
  const chart = (sources, sinks, aria) => split(sources, sinks, aria, false) + split(sources, sinks, aria, true);

  const fact = (label, v) => `<div><span>${esc(label)}</span><b>${esc(v)}</b></div>`;
  const note = (t) => `<p class="rp-note">${esc(t)}</p>`;

  function render(d) {
    const m = d && d.money;
    if (!d || !d.showCost || !m) return '';
    css();
    if (m.goodsSold == null) {
      return `<section class="kpg-card mn-card"><h3>${esc(L('Où est votre argent', 'Where your money is', 'فين مشات فلوسك'))}</h3>
        <p class="rp-note"><b>${esc(L('Aucune donnée', 'No data', 'ما كاين حتى معلومة'))}</b></p>
        ${note(L('Renseignez le coût de vos plats (fiches recettes) ou le prix d’achat de vos produits (Inventaire produits) : Kiwi pourra dire combien la marchandise vous a coûté, ce qui dort dans le stock et ce qu’il vous reste.',
          'Enter the cost of your dishes (recipes) or your products’ purchase prices (Product inventory): Kiwi can then tell what your goods cost, what sits in stock and what you have left.',
          'دخّل التكلفة ديال الأطباق ديالك (الوصفات) ولا ثمن الشراء ديال السلع ديالك (المخزون) : Kiwi غادي يقول ليك شحال كلفاتك السلعة، شحال ناعسة فالمخزون وشحال بقا ليك.'))}</section>`;
    }

    /* 1. Où est passé l'argent des ventes. « Argent du patron » (boutique,
       maison, reports-capital.js) : ce qu'il a mis entre à gauche avec les
       ventes, ce qu'il a repris sort à droite ; jamais une vente ni une dépense. */
    const cap = m.capital, CP = window.KiwiReportCapital;
    const capBtn = cap && CP && CP.canEdit(d) ? CP.button() : '';
    /* Le loyer et les salaires du mois se divisent par ses jours (_overheads.js) :
       la part de la période sort ici, le petit texte dit le mois et le nombre de jours. */
    const exp = m.others || m.expenses || [], part = m.oneDay ? L(', part du jour', ', one day’s share', '، حصة النهار') : '';
    let perDay = '';
    try { const p = m.perDay; perDay = p ? window.KiwiCharges.perDayText({ ...p, fixed: p.fixed / 100, staff: p.staff / 100, perDay: p.cents / 100 }, m.today) : ''; } catch (_) { perDay = ''; }
    const top = exp.slice(0, 4), rest = exp.slice(4).reduce((t, x) => t + x.cents, 0);
    const left = L('Argent restant', 'Money left', 'الفلوس اللي بقات');
    const sinks = [
      { label: L('Marchandise vendue, au prix d’achat', 'Goods sold, at purchase price', 'السلعة المبيوعة بثمن الشراء'), cents: m.goodsSold, sign: -1 },
      { label: L('Stock acheté, encore en magasin', 'Stock bought, still in the shop', 'سلعة مشرية باقية فالمحل'), cents: m.stockBought || 0, sign: -1 },
      { label: L('Marchandise payée, en route', 'Goods paid, on the way', 'سلعة مخلصة، فالطريق'), cents: m.enRoute || 0, sign: -1 },
      { label: L('Marchandise achetée, ni vendue ni en stock', 'Goods bought, neither sold nor in stock', 'سلعة مشرية لا تباعت لا فالمخزون'), cents: m.unexplained || 0, sign: -1 },
      { label: L('Salaires', 'Salaries', 'الأجور') + part, cents: m.staff || 0, sign: -1 },
      { label: L('Charges fixes', 'Fixed costs', 'المصاريف الثابتة') + part, cents: m.fixed || 0, sign: -1 },
    ].concat(top.map((x) => ({ label: L('Dépenses · ', 'Expenses · ', 'المصاريف · ') + catName(x.cat), cents: x.cents, sign: -1 })))
      .concat(rest ? [{ label: L('Autres dépenses', 'Other expenses', 'مصاريف أخرى'), cents: rest, sign: -1 }] : [])
      .concat(cap ? [{ label: L('Repris par vous', 'Taken out by you', 'اللي خديتي ليك'), cents: cap.draw, sign: -1 },
        { label: L('Prêt remboursé', 'Loan repaid', 'السلف اللي ترجع'), cents: cap.repay, sign: -1 }] : [])
      .concat(m.cash > 0 ? [{ label: left, cents: m.cash, cls: 'keep' }] : []);
    const sources = [{ label: L('Ventes encaissées', 'Sales collected', 'المبيعات المقبوضة'), cents: m.sales }]
      .concat(cap ? [{ label: L('Argent apporté par vous', 'Money you put in', 'الفلوس اللي حطيتي'), cents: cap.own },
        { label: L('Prêt reçu', 'Loan received', 'السلف'), cents: cap.loan }] : [])
      .concat(m.cash < 0 ? [{ label: cap ? L('Manque, apport pas encore saisi', 'Shortfall, money put in not entered yet', 'الخصاص، مساهمة باقي ما تسجلاتش')
        : m.perDay && m.basis !== 'since-opening' ? L('Manque pour tout couvrir', 'Short of covering it all', 'الخصاص باش يتغطى كلشي')
          : L('Manque, payé de votre poche', 'Shortfall, paid from your pocket', 'الخصاص، من جيبك'), cents: -m.cash, cls: 'deficit' }] : []);
    /* Plus que les ventes à gauche (argent apporté, prêt, manque) : ce n'est plus seulement l'argent des ventes. */
    const flowTitle = sources.filter((n) => n.cents > 0).length > 1 ? L('Où est passé l’argent', 'Where the money went', 'فين مشات الفلوس') : L('Où est passé l’argent des ventes', 'Where the sales money went', 'فين مشات فلوس المبيعات');
    const flowSvg = chart(sources, sinks, flowTitle);
    const basis = m.basis === 'since-opening'
      ? L('La période part de votre première vente : tout le stock d’aujourd’hui a été acheté pendant cette période.',
        'This period starts at your first sale: all of today’s stock was bought during it.',
        'هاد الفترة كتبدا من أول بيعة : كل السلعة اللي فالمخزون اليوم تشرات فهاد الفترة.')
      : L('Sur cette période, Kiwi compte que vous avez racheté ce que vous avez vendu. Pour voir l’argent placé dans le stock et la valeur de votre commerce, choisissez une période qui part de votre première vente, par exemple Année.',
        'For this period, Kiwi counts that you bought back what you sold. To see the money put into stock and the value of your shop, pick a period that starts at your first sale, for example Year.',
        'فهاد الفترة، Kiwi كيحسب بلي عاودتي شريتي داكشي اللي بعتي. باش تشوف الفلوس اللي فالمخزون وقيمة المحل، ختار فترة كتبدا من أول بيعة، بحال العام.');
    const card1 = `<section class="kpg-card mn-card">
      <div class="mn-head"><h3>${esc(flowTitle)}</h3><b class="${m.cash < 0 ? 'neg' : ''}">${esc(left)} : ${esc(m.cash < 0 ? '−' + mad(-m.cash) : mad(m.cash))}</b></div>
      ${flowSvg}
      ${perDay ? `<p class="rp-note" data-mn-perday>${esc(perDay)}</p>` : ''}
      <div class="mn-facts">${fact(L('Achats de marchandise', 'Stock purchases', 'شراء السلعة'), mad(m.purchases))}${fact(m.fixed || m.staff ? L('Charges, salaires et dépenses', 'Fixed costs, salaries and expenses', 'المصاريف والأجور') : L('Dépenses', 'Expenses', 'المصاريف'), mad(m.expensesTotal))}${fact(L('Ventes encaissées', 'Sales collected', 'المبيعات المقبوضة'), mad(m.sales))}</div>
      ${note(basis)}
      ${m.supplierPaid ? note(L(`Vos achats de marchandise (${mad(m.supplierPaid)} : fournisseurs, viande, légumes, épicerie, boissons) sont comptés une seule fois, dans la marchandise et pas dans les dépenses.`
        + (m.unexplained ? ` Ils dépassent ce qui a été vendu et ce qui est en stock de ${mad(m.unexplained)} : marchandise pas encore vendue, perdue, offerte ou pas saisie dans le stock.` : ''),
        `Your goods purchases (${mad(m.supplierPaid)}: suppliers, meat, vegetables, groceries, drinks) count once, as goods and not as expenses.`
        + (m.unexplained ? ` They are ${mad(m.unexplained)} more than what was sold and what is in stock: goods not sold yet, lost, given away or not entered in stock.` : ''),
        `شراء السلعة ديالك (${mad(m.supplierPaid)} : الموردين، اللحم، الخضرة، البقالة، المشروبات) محسوب مرة وحدة، فالسلعة ماشي فالمصاريف.`
        + (m.unexplained ? ` فاتو داكشي اللي تباع واللي فالمخزون ب ${mad(m.unexplained)} : سلعة باقي ما تباعتش، ضاعت، تعطات ولا ما تدخلاتش للمخزون.` : ''))) : ''}
      ${cap ? note(L('Les achats de marchandise sont calculés avec vos prix d’achat. L’argent que vous avez mis, les prêts, ce que vous avez repris et la marchandise en route viennent de « Argent du patron » : ce ne sont ni des ventes ni des dépenses.',
        'Stock purchases are worked out from your purchase prices. Money you put in, loans, what you took out and goods on the way come from “Owner’s money”: they are neither sales nor expenses.',
        'شراء السلعة محسوب بثمن الشراء ديالك. الفلوس اللي حطيتي، السلف، اللي خديتي والسلعة اللي فالطريق جايين من « فلوس مول المحل » : ماشي مبيعات وماشي مصاريف.'))
      : note(L('Les achats de marchandise sont calculés avec vos prix d’achat. Votre fond de caisse de départ et l’argent que vous avez apporté ne sont pas comptés : Kiwi ne les connaît pas.',
        'Stock purchases are worked out from your purchase prices. Your starting float and any money you put in yourself are not counted: Kiwi does not know them.',
        'شراء السلعة محسوب بثمن الشراء ديالك. الفلوس اللي بديتي بيها والفلوس اللي زدتي من جيبك ما محسوبينش : Kiwi ما كيعرفهومش.'))}
      ${capBtn}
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
      card2 = `<section class="kpg-card mn-card"><h3>${esc(L('Valeur de votre commerce', 'Value of your shop', 'قيمة المحل ديالك'))}</h3>
        <div class="mn-facts">${stockFact}${owedFact}</div>${unpriced}
        ${note(L('La valeur se lit depuis votre première vente. Choisissez une période qui en part, par exemple Année.',
          'The value is read from your first sale. Pick a period that starts there, for example Year.',
          'القيمة كتقرا من أول بيعة. ختار فترة كتبدا منها، بحال العام.'))}${owedNote}</section>`;
    } else {
      const value = L('Valeur de votre commerce', 'Value of your shop', 'قيمة المحل ديالك');
      const svg = chart(
        [{ label: value, cents: m.value }].concat(m.cash < 0 ? [{ label: L('Argent qui manque', 'Money short', 'الفلوس الناقصة'), cents: -m.cash, cls: 'deficit' }] : []),
        [{ label: left, cents: Math.max(0, m.cash), cls: 'keep' },
          { label: L('Stock au prix d’achat', 'Stock at purchase price', 'المخزون بثمن الشراء'), cents: st.cents, cls: 'stock' },
          { label: L('Marchandise en route', 'Goods on the way', 'سلعة فالطريق'), cents: m.enRoute || 0, cls: 'stock' },
          { label: L('On vous doit', 'Owed to you', 'الكريدي اللي عند الناس'), cents: owed.cents, cls: 'owed' }], value);
      /* Gagné ou perdu depuis l'ouverture : la valeur moins ce que le patron
         a mis (net) et le prêt qui reste (_reports-capital.js). */
      const net = cap ? cap.own - cap.draw : 0, r = m.result;
      const verdict = cap && r != null ? `${cap.own || cap.loan ? `<div class="mn-facts">${fact(L('Apporté par vous, net', 'Put in by you, net', 'اللي حطيتي، صافي'), net < 0 ? '−' + mad(-net) : mad(net))}${cap.debt ? fact(L('Prêt à rembourser', 'Loan to repay', 'السلف اللي باقي'), mad(cap.debt)) : ''}${fact(r < 0 ? L('Perdu depuis l’ouverture', 'Lost since opening', 'الخسارة من نهار تحل') : L('Gagné depuis l’ouverture', 'Made since opening', 'الربح من نهار تحل'), (r < 0 ? '−' : '+') + mad(Math.abs(r)))}</div>` : ''}
        ${note(cap.own || cap.loan ? L(`Votre commerce vaut ${mad(m.value)}. Vous y avez mis ${mad(net)} net${cap.debt ? ` et il doit encore ${mad(cap.debt)} de prêt` : ''} : il vous a fait ${r < 0 ? 'perdre' : 'gagner'} ${mad(Math.abs(r))}.`,
          `Your business is worth ${mad(m.value)}. You put in ${mad(net)} net${cap.debt ? ` and it still owes ${mad(cap.debt)} on the loan` : ''}: it has ${r < 0 ? 'lost you' : 'made you'} ${mad(Math.abs(r))}.`,
          `المحل ديالك كيسوا ${mad(m.value)}. حطيتي فيه ${mad(net)} صافي${cap.debt ? ` وباقي عليه ${mad(cap.debt)} ديال السلف` : ''} : ${r < 0 ? 'خسّرك' : 'ربّحك'} ${mad(Math.abs(r))}.`)
          : L('Ajoutez dans « Argent du patron » l’argent mis au départ : Kiwi pourra dire si le commerce a gagné ou perdu depuis l’ouverture.',
            'Add the money put in at the start in “Owner’s money”: Kiwi can then tell whether the business has made or lost money since it opened.',
            'زيد ف« فلوس مول المحل » الفلوس اللي بديتي بيها : Kiwi غادي يقول ليك واش المحل ربح ولا خسر من نهار تحل.'))}` : '';
      card2 = `<section class="kpg-card mn-card">
        <div class="mn-head"><h3>${esc(value)}</h3><b class="${m.value < 0 ? 'neg' : ''}">${esc(m.value < 0 ? '−' + mad(-m.value) : mad(m.value))}</b></div>
        ${svg}
        <div class="mn-facts">${fact(left, m.cash < 0 ? '−' + mad(-m.cash) : mad(m.cash))}${stockFact}${owedFact}</div>
        ${verdict}${unpriced}${m.cash < 0 ? note(L('L’argent restant est négatif : les achats et les dépenses ont dépassé les ventes, la différence est venue de votre poche ou d’un fournisseur pas encore payé.',
          'Money left is negative: purchases and expenses went past sales, the gap came from your own pocket or a supplier not paid yet.',
          'الفلوس اللي بقات تحت الصفر : الشرا والمصاريف فاتو المبيعات، الفرق جا من جيبك ولا من مورّد باقي ما تخلص.')) : ''}${owedNote}</section>`;
    }
    return card1 + card2;
  }

  window.KiwiReportMoney = { render, split, catName };
})();
