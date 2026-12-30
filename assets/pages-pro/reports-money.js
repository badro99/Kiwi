/* Rapports › Résumé · « Où est passé l'argent des ventes » (Athletica Wear,
 * 15 déc. 2026 ; refait le 20 déc. avec Astra et Fable).
 *
 * La réponse d'abord : ce qui devrait rester, et « sur 100 MAD vendus, il vous
 * en reste 41 ». Ensuite le flux : ce qui entre, une caisse, et cinq familles
 * au plus (marchandise ; salaires et charges fixes ; dépenses ; ce que le
 * patron a repris ; ce qui reste). Une famille s'ouvre sur son détail, sa note
 * de calcul et la page qui l'explique. Aucun paragraphe sous le graphe : chaque
 * règle de calcul se lit là où son chiffre est écrit.
 *
 * Aucun texte dans le dessin et rien n'est mesuré dans la page : les hauteurs
 * sont calculées ici, en pixels, et les lignes HTML les prennent. Deux libellés
 * ne peuvent donc plus se chevaucher. Sous 700 px (téléphone, papier) le flux
 * laisse place à une barre : un flux couché ne se lit pas à cette largeur.
 *
 * Les parts en % s'additionnent toujours à leur total (plus fort
 * reste). Une famille minuscule garde 3 px sans en prendre aux autres. On ne
 * sait pas quel dirham a payé quoi : toutes les sources passent par UNE caisse.
 *
 * Les chiffres viennent du serveur (functions/api/_reports-money.js), patron
 * seul. Ce fichier ne calcule rien d'autre que des parts. */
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
.mn-card{--mn-keep:var(--atlas,#0B6E4F);--mn-out:var(--n-500,#6F6C65);--mn-bad:var(--danger,#B3261E);--mn-line:var(--n-200,rgba(10,15,13,.1));container-type:inline-size;display:grid;gap:20px}
html[data-theme="dark"] .mn-card{--mn-keep:var(--mint,#7DF2B0)}
.mn-card p{margin:0}
.mn-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px 16px}
.mn-head h3{margin:0 0 14px}
.mn-q{font-size:13px;color:var(--n-600,#4d4a44)}
.mn-n{display:block;margin:2px 0 6px;font-size:28px;line-height:1.15;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--mn-keep)}
.mn-n.bad,.mn-sum .bad{color:var(--mn-bad)}
.mn-say{font-size:16px;line-height:1.4;color:var(--ink,#0A0F0D)}.mn-say b{font-weight:600}
.mn-svg{display:none}
.mn-s{display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:14px;padding:3px 0}.mn-s.bad{display:none}
.mn-s b{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--mn-keep);white-space:nowrap}
.mn-s.bad,.mn-s.bad b{color:var(--mn-bad)}
.mn-bar{position:relative;display:flex;height:28px;margin:8px 0 4px;border-radius:8px;overflow:hidden}
.mn-bar i{flex:var(--w) 0 0;box-sizing:border-box;min-width:0;border-inline-end:2px solid transparent;background:var(--c);background-clip:padding-box;opacity:var(--o);transition:opacity .15s}
.mn-bar .cut{position:absolute;inset-block:0;inset-inline-end:0;width:var(--w);opacity:1;border-inline-end:0;background-clip:border-box;border-inline-start:2px solid var(--ink,#0A0F0D);background:repeating-linear-gradient(135deg,var(--mn-bad) 0 5px,transparent 5px 9px)}
.mn-cap{display:flex;justify-content:flex-end;padding-inline-end:max(0px,calc(var(--w) - 5.5em));font-size:12px;color:var(--mn-bad)}
.mn-rows{--mn-o:1}
.mn-row{position:relative;display:flex;align-items:center;gap:12px;box-sizing:border-box;width:calc(100% + 20px);min-height:60px;margin-inline:-10px;padding:8px 10px;border:0;border-radius:12px;background:none;font:inherit;color:inherit;text-align:start;cursor:pointer;transition:background-color .15s}
.mn-row::before{content:"";flex:none;align-self:stretch;width:4px;margin-block:4px;border-radius:2px;background:var(--c);opacity:var(--o)}
.mn-u{margin-inline-start:.15em;font-size:12px;font-weight:500;letter-spacing:0;opacity:.75}.mn-n .mn-u{font-size:16px}
.mn-row>span{flex:1;min-width:0;font-size:14px;font-weight:500;line-height:1.3}
.mn-row small{display:block;margin-top:2px;font-size:13px;font-weight:400;color:var(--n-600,#4d4a44)}
.mn-row b{flex:none;font-size:16px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.mn-row.keep b{color:var(--mn-keep)}
.mn-row svg{flex:none;width:20px;height:20px;color:var(--n-500,#6F6C65);transition:transform .31s cubic-bezier(.34,1.45,.5,1)}
.mn-row[aria-expanded="true"] svg{transform:rotate(180deg)}
.mn-row[aria-expanded="true"],.mn-row.lit{background:var(--n-100,rgba(10,15,13,.05))}
.mn-row:focus-visible{outline:2px solid var(--mn-keep);outline-offset:-2px}
.mn-kids{display:grid;gap:10px;margin:4px 0 12px;padding:14px 16px;border-radius:12px;background:var(--n-100,rgba(10,15,13,.05))}
.mn-kids[hidden]{display:none}
.mn-kids ul{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.mn-kids li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;align-items:baseline;font-size:14px}
.mn-kids li>b{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.mn-kids li>b{grid-column:2;grid-row:1;justify-self:end}.mn-kids li i{grid-column:1;grid-row:2;align-self:center;height:4px;border-radius:2px;background:linear-gradient(var(--c),var(--c)) 0 0/var(--w) 100% no-repeat,var(--mn-line)}
html[dir="rtl"] .mn-kids li i{background-position:100% 0,0 0}
.mn-kids li small{grid-column:2;grid-row:2;text-align:end;font-size:13px;color:var(--n-600,#4d4a44)}
.mn-kids p{max-width:74ch;font-size:13px;line-height:1.5;color:var(--n-600,#4d4a44)}
.mn-links{display:flex;flex-wrap:wrap;gap:8px}.mn-links .kb{text-decoration:none}
.mn-todo{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;font-size:14px;line-height:1.45}
.mn-todo svg{flex:none;width:20px;height:20px}.mn-todo>span{flex:1;min-width:220px}.mn-todo .kb{text-decoration:none}
.mn-parts{display:grid;gap:4px 24px;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))}
.mn-parts .mn-row{width:auto;margin-inline:0;padding-inline:0;cursor:default}
.mn-sum{display:grid;gap:8px;max-width:520px;padding-top:16px;border-top:1px solid var(--mn-line);font-size:14px}
.mn-sum div{display:flex;justify-content:space-between;gap:16px}.mn-sum b{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.mn-sum .tot{padding-top:10px;border-top:1px solid var(--mn-line);font-size:16px;font-weight:600}.mn-sum .tot b:not(.bad){color:var(--mn-keep)}
@media screen{@container (min-width:700px){
.mn-flow{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(290px,1fr);column-gap:16px;direction:inherit}
.mn-flow .mn-bar,.mn-flow .mn-cap{display:none}
.mn-in{position:relative;grid-column:1;grid-row:1/span var(--n);height:var(--h)}
.mn-svg{display:block;width:100%;height:100%}
html[dir="rtl"] .mn-svg{transform:scaleX(-1)}
.mn-s,.mn-s.bad{display:flex;position:absolute;inset-inline-start:0;top:var(--t);height:var(--s);width:40.6%;box-sizing:border-box;padding:0 10px;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;font-size:13px;line-height:1.25;pointer-events:none}
.mn-s.side{width:26.5%;padding:0;align-items:flex-start;text-align:start}
.mn-rows{display:contents}
.mn-rows .mn-row{width:auto;margin-inline:0;padding-inline:14px 10px;grid-column:2;grid-row:var(--r);height:var(--s);min-height:0;margin-bottom:8px}
.mn-rows .mn-row::before{display:none}
.mn-rows .mn-kids{grid-column:1/-1;grid-row:calc(var(--n) + 1);margin:12px 0 0;padding:16px 20px;animation:mn-in .2s ease-out}
.mn-kids li{grid-template-columns:minmax(0,17rem) minmax(0,1fr) 8.5rem 5.5rem;align-items:center}
.mn-kids li i{grid-column:2;grid-row:1}.mn-kids li>b{grid-column:3;text-align:end}.mn-kids li small{grid-column:4;grid-row:1}
}}
@keyframes mn-in{from{opacity:0}}
@keyframes mn-draw{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}
.mn-go .mn-svg{animation:mn-draw .55s cubic-bezier(.2,.7,.2,1)}
.mn-svg path,.mn-svg rect{transition:opacity .15s}
.mn-svg .rib{cursor:pointer}
.mn-svg .out{fill:var(--mn-out)}.mn-svg .keep{fill:var(--mn-keep)}.mn-svg .bad{fill:var(--mn-bad)}
.mn-svg .a{stop-color:var(--mn-keep);stop-opacity:.03}.mn-svg .b{stop-color:var(--mn-keep);stop-opacity:.3}
.mn-svg .a.bad{stop-color:var(--mn-bad)}.mn-svg .b.bad{stop-color:var(--mn-bad)}
.mn-svg .rib.out{opacity:.2}.mn-svg .rib.keep{opacity:.3}
.mn-lit .rib:not(.lit){opacity:.08}.mn-lit .rib.lit.out{opacity:.42}.mn-lit .rib.lit.keep{opacity:.5}
.mn-lit .mn-bar i:not(.lit):not(.cut){opacity:calc(var(--o)*.35)}
@media (prefers-reduced-motion:reduce){.mn-go .mn-svg,.mn-rows .mn-kids{animation:none}.mn-row svg{transition:none}}
`;
  /* La feuille imprimée (reports-views.js › printable) ouvre tout : on ne
     touche pas une ligne sur du papier. */
  const PRINT = '.mn-row[aria-expanded="true"],.mn-row.lit{background:none}.mn-lit .mn-bar i:not(.lit):not(.cut){opacity:var(--o)}.mn-go .mn-svg{animation:none}.mn-kids[hidden]{display:grid}.mn-row svg,.mn-card .kb{display:none}.mn-card{break-inside:auto}.mn-row,.mn-kids li{break-inside:avoid}.mn-card *{print-color-adjust:exact;-webkit-print-color-adjust:exact}';
  function css() {
    if (document.getElementById('mn-css')) return;
    const s = document.createElement('style');
    s.id = 'mn-css';
    s.textContent = CSS + '@media print{' + PRINT + '}';
    document.head.appendChild(s);
  }

  /* Google Material Symbols : expand_more, error. */
  const I = {
    more: 'M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z',
    error: 'M508.5-291.5Q520-303 520-320t-11.5-28.5Q497-360 480-360t-28.5 11.5Q440-337 440-320t11.5 28.5Q463-280 480-280t28.5-11.5ZM440-440h80v-240h-80v240Zm40 360q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z',
  };
  const ic = (k) => `<svg viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="${I[k]}"/></svg>`;
  /* Le montant en grand, son unité plus légère, comme les chiffres du gabarit. */
  const num = (c) => { const t = mad(c), n = (/^[\d\s.,\u00a0\u202f−-]+/.exec(t) || [''])[0].trim(); return n && n !== t ? `<bdi>${esc(n)} <span class="mn-u">${esc(t.slice(t.indexOf(n) + n.length).trim())}</span></bdi>` : `<bdi>${esc(t)}</bdi>`; };
  const note = (t) => (t ? `<p>${esc(t)}</p>` : '');
  const sum = (list) => list.reduce((t, x) => t + x.cents, 0);

  /* Le lien vers la page qui explique : la première que ce commerce a vraiment. */
  function link(pages, text) {
    const key = pages.find((k) => { const a = document.querySelector(`.sidebar [data-nav="${k}"]`); return a && !a.hidden && getComputedStyle(a).display !== 'none'; });
    return key ? `<a class="kb sm" href="#/${key}">${esc(text)}</a>` : '';
  }

  /* Des parts entières qui s'additionnent à `total` (plus fort reste). */
  function parts(list, total) {
    const T = sum(list);
    if (!(T > 0)) return list.map(() => 0);
    const raw = list.map((x) => (x.cents / T) * total), out = raw.map(Math.floor);
    raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).slice(0, Math.round(total - out.reduce((t, v) => t + v, 0))).forEach(([, i]) => { out[i]++; });
    return out;
  }
  const on100 = (n) => (n < 1 ? L('moins de 1\u00a0%', 'less than 1%', 'قل من 1%') : L(`${n}\u00a0%`, `${n}%`, `${n}%`));

  /* Le dessin : ce qui entre (à gauche) se verse dans une caisse, d'où partent
     les familles. `rows` sont les hauteurs des lignes HTML, en pixels. */
  const GAP = 8;
  function geometry(sources, sinks) {
    const T = sum(sinks), th = sinks.map((n) => Math.max(3, (n.cents / T) * 200)), P = th.reduce((t, h) => t + h, 0);
    const S = sum(sources), sh = sources.map((n) => Math.max(3, (n.cents / S) * P)), slot = sh.map((h) => Math.max(h, sources.length > 1 ? 54 : 0));
    const srcH = slot.reduce((t, h) => t + h, 0) + 10 * (slot.length - 1);
    const rows = th.map((h) => Math.max(60, h + 4));
    const short = srcH + 8 - (rows.reduce((t, h) => t + h, 0) + GAP * rows.length);
    if (short > 0) rows.forEach((h, i) => { rows[i] = h + short / rows.length; });
    return { th, P, sh, slot, srcH, rows: rows.map(Math.round) };
  }
  let uid = 0;
  function draw(sources, sinks, g) {
    const H = g.rows.reduce((t, h) => t + h + GAP, 0), W = 640, x1 = 252, x2 = 260, x3 = 632, id = 'mn' + (++uid);
    const one = sources.length === 1, barTop = (H - GAP - g.P) / 2, f = (v) => Math.round(v * 10) / 10;
    let y = (H - GAP - g.srcH) / 2, p = barTop;
    const tops = [], left = sources.map((n, i) => {
      const h = g.sh[i], top = y + (g.slot[i] - h) / 2, flare = one ? Math.min(12, Math.max(0, barTop)) : 0, x0 = one ? 0 : 168;
      tops.push(y); y += g.slot[i] + 10;
      const a = p; p += h;
      const c = (x0 + x1) / 2, bad = n.bad ? ' bad' : '';
      return `<path fill="url(#${id}${bad ? 'r' : 'g'})" d="M0,${f(top - flare)} ${one ? '' : `H${x0}`} C${c},${f(top - flare)} ${c},${f(a)} ${x1},${f(a)} V${f(a + h)} C${c},${f(a + h)} ${c},${f(top + h + flare)} ${x0},${f(top + h + flare)} ${one ? '' : 'H0'} Z"/><rect class="${bad ? 'bad' : 'keep'}" x="${x1}" y="${f(a)}" width="${x2 - x1}" height="${f(h)}"/>`;
    }).join('');
    let s = barTop, r = 0;
    const right = sinks.map((n, i) => {
      const h = g.th[i], a = s, b = r + (g.rows[i] - h) / 2, c = (x2 + x3) / 2, k = n.keep ? 'keep' : 'out';
      s += h; r += g.rows[i] + GAP;
      return `<path class="rib ${k}${open === n.k ? ' lit' : ''}" data-mn-k="${n.k}" d="M${x2},${f(a)} C${c},${f(a)} ${c},${f(b)} ${x3},${f(b)} V${f(b + h)} C${c},${f(b + h)} ${c},${f(a + h)} ${x2},${f(a + h)} Z"/><rect class="${k}" x="${x3}" y="${f(b)}" width="8" height="${f(h)}" rx="2" opacity="${n.keep ? 1 : .7}"/>`;
    }).join('');
    const grad = (n, bad) => `<linearGradient id="${id}${n}"><stop class="a${bad}" offset="${one ? 0 : .6}"/><stop class="b${bad}" offset="1"/></linearGradient>`;
    return { H, tops, svg: `<svg class="mn-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs>${grad('g', '')}${grad('r', ' bad')}</defs>${left}${right}</svg>` };
  }

  /* La famille ouverte et le dernier montant dessiné survivent au rafraîchissement
     de la page : une ligne ouverte ne se referme pas sous le doigt, et le flux
     ne se redessine que si les chiffres ont changé. */
  let open = '', drawn = '', held = '';
  const tone = (n, i) => `--c:var(${n.keep ? '--mn-keep' : '--mn-out'});--o:${n.keep ? 1 : [1, .7, .48, .32][i] || .32}`;

  function flow(sources, sinks, base, cutText, of) {
    const T = sum(sinks), shares = base > 0 ? parts(sinks, Math.round((100 * T) / base)) : null;
    const g = geometry(sources, sinks), d = draw(sources, sinks, g), short = sources.find((n) => n.bad);
    const labels = sources.map((n, i) => `<div class="mn-s${n.bad ? ' bad' : ''}${sources.length > 1 ? ' side' : ''}" style="--t:${Math.round(d.tops[i])}px;--s:${Math.round(g.slot[i])}px"><span>${esc(n.label)}</span><b>${num(n.cents)}</b></div>`).join('');
    const bar = `<div class="mn-bar" aria-hidden="true">${sinks.map((n, i) => `<i${open === n.k ? ' class="lit"' : ''} data-mn-k="${n.k}" style="--w:${((100 * n.cents) / T).toFixed(2)};${tone(n, i)}"></i>`).join('')}${short ? `<i class="cut" style="--w:${((100 * short.cents) / T).toFixed(2)}%"></i>` : ''}</div>${short ? `<p class="mn-cap" style="--w:${((100 * short.cents) / T).toFixed(2)}%">${esc(cutText)}</p>` : ''}`;
    const rows = sinks.map((n, i) => {
      const on = open === n.k, sh = shares ? on100(shares[i]) : '', kids = n.kids || [], ks = shares && kids.length ? parts(kids, shares[i]) : [];
      const list = kids.length ? `<ul>${kids.map((x, j) => `<li><span>${esc(x.label)}</span><i style="--w:${((100 * x.cents) / n.cents).toFixed(1)}%;${tone(n, i)}"></i><b>${num(x.cents)}</b>${shares ? `<small>${esc(on100(ks[j]))}</small>` : ''}</li>`).join('')}</ul>` : '';
      return `<button type="button" class="mn-row${n.keep ? ' keep' : ''}${on ? ' lit' : ''}" data-mn-k="${n.k}" data-mn-row aria-expanded="${on}" aria-controls="mn-k-${n.k}" aria-label="${esc([n.label, mad(n.cents), sh && sh + of].filter(Boolean).join(', '))}" style="--r:${i + 1};--s:${g.rows[i]}px;${tone(n, i)}"><span>${esc(n.label)}${sh ? `<small>${esc(sh)}</small>` : ''}</span><b>${num(n.cents)}</b>${ic('more')}</button>
        <div class="mn-kids" id="mn-k-${n.k}" role="group" aria-label="${esc(n.label)}"${on ? '' : ' hidden'}>${list}${(n.notes || []).map(note).join('')}${n.link ? `<div class="mn-links">${n.link}</div>` : ''}</div>`;
    }).join('');
    return `<div class="mn-flow" style="--n:${sinks.length};--h:${d.H}px"><div class="mn-in">${d.svg}${labels}${bar}</div><div class="mn-rows">${rows}</div></div>`;
  }

  const todo = (text, a) => `<div class="mn-todo">${ic('error')}<span>${esc(text)}</span>${a || ''}</div>`;
  const stockLink = () => link(['stock', 'inventory'], L('Vérifier le stock', 'Check the stock', 'راجع المخزون'));

  function render(d) {
    const m = d && d.money;
    if (!d || !d.showCost || !m) return '';
    css();
    /* La page se rafraîchit seule, en passant par « Chargement » : le clavier
       revient sur la ligne où il était. */
    if (held) requestAnimationFrame(() => { if (held && (!document.activeElement || document.activeElement === document.body)) document.querySelector(`[data-mn-row][data-mn-k="${held}"]`)?.focus({ preventScroll: true }); });
    if (m.goodsSold == null) {
      return payoutCard(m) + `<section class="kpg-card mn-card"><div class="mn-head"><h3 style="margin:0">${esc(L('Combien vous reste-t-il ?', 'How much do you have left?', 'شحال بقا ليك ؟'))}</h3></div>
        <p class="mn-say">${esc(link(['inventory'], '-') ? L('Ajoutez vos prix d’achat dans Inventaire produits. Kiwi dira ce que la marchandise vous a coûté et ce qu’il vous reste.', 'Add your purchase prices in Product inventory. Kiwi will tell you what your goods cost and what you have left.', 'زيد ثمن الشراء ديال السلع ديالك فالمخزون. Kiwi غادي يقول ليك شحال كلفاتك السلعة وشحال بقا ليك.') : L('Ajoutez vos prix d’achat ou le coût de vos plats (fiches recettes). Kiwi dira ce que la marchandise vous a coûté et ce qu’il vous reste.',
          'Add your purchase prices or the cost of your dishes (recipes). Kiwi will tell you what your goods cost and what you have left.',
          'زيد ثمن الشراء ديال السلع ديالك ولا التكلفة ديال الأطباق (الوصفات). Kiwi غادي يقول ليك شحال كلفاتك السلعة وشحال بقا ليك.'))}</p>
        ${link(['inventory', 'recipes', 'menu', 'stock'], L('Ajouter mes prix d’achat', 'Add my purchase prices', 'زيد ثمن الشراء'))}</section>`;
    }
    return moneyCard(d, m) + payoutCard(m) + valueCard(m);
  }

  /* L'argent des plateformes de livraison (Browse, 28 déc. 2026) : la vente est
     au chiffre le jour où elle est faite, ici on dit quand l'argent arrive. */
  const PF = { glovo: 'Glovo', kooul: 'Kooul', yassir: 'Yassir' };
  const pfName = (x) => PF[x.id] || x.name || x.id;
  const dm = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
  function payoutCard(m) {
    const P = m.platforms || {}, wait = P.waiting || [], paid = P.paid || [];
    if (!wait.length && !paid.length) return '';
    const line = (x, late) => `<div class="mn-row" style="--c:var(${late ? '--mn-out' : '--mn-keep'});--o:${late ? .45 : 1}"><span>${esc(pfName(x))}<small>${esc(late
      ? L(`À recevoir, versement le ${dm(x.at)}`, `To receive, payout on ${dm(x.at)}`, `باقي ما وصل، التحويل ${dm(x.at)}`) : L(`Versement du ${dm(x.at)}`, `Payout of ${dm(x.at)}`, `تحويل ${dm(x.at)}`))}</small></span><b>${num(x.cents)}</b></div>`;
    return `<section class="kpg-card mn-card"><div class="mn-head"><div><h3 style="margin-bottom:6px">${esc(L('Versements des plateformes de livraison', 'Delivery platform payouts', 'تحويلات منصات التوصيل'))}</h3>
      <p class="mn-say">${esc(L('Ces ventes sont déjà comptées le jour où elles ont été faites. Ici, vous voyez quand l’argent arrive.', 'These sales are already counted on the day they were made. Here you see when the money arrives.', 'هاد المبيعات محسوبة نهار تباعت. هنا كتشوف فوقاش كيوصلو الفلوس.'))}</p></div></div>
      <div class="mn-parts">${wait.map((x) => line(x, true)).join('')}${paid.slice().reverse().map((x) => line(x)).join('')}</div>
      <p class="rp-note">${esc(L('Montants avant la commission de la plateforme. Comparez avec le virement reçu.', 'Amounts before the platform’s commission. Compare with the transfer you received.', 'المبالغ قبل عمولة المنصة. قارنها مع التحويل اللي وصلك.'))}</p></section>`;
  }

  function moneyCard(d, m) {
    /* « Argent du patron » (boutique, maison, reports-capital.js) : ce qu'il a
       mis entre avec les ventes, ce qu'il a repris sort ; jamais une vente ni
       une dépense. */
    const cap = m.capital, CP = window.KiwiReportCapital, opening = m.basis === 'since-opening';
    const capBtn = cap && CP && CP.canEdit(d) ? CP.button() : '';
    const of = (list) => list.filter((x) => x.cents > 0);
    const entered = of([{ label: L('Ventes encaissées', 'Sales collected', 'المبيعات المقبوضة'), cents: m.sales }]
      .concat(cap ? [{ label: L('Argent apporté par vous', 'Money you put in', 'الفلوس اللي حطيتي'), cents: cap.own },
        { label: L('Prêt reçu', 'Loan received', 'السلف'), cents: cap.loan }] : []));
    const cheques = m.owed ? (m.owed.inCash || 0) - (m.owed.platforms || 0) : 0, base = sum(entered), onlySales = entered.length === 1 && m.sales > 0;
    const sources = entered.concat(m.cash < 0 ? [{ bad: true, cents: -m.cash, label: L('Manque pour tout couvrir', 'Short of covering it all', 'الخصاص باش يتغطى كلشي') }] : []);

    /* Vendu pendant la période, pas encore dans la main : les chèques, et ce que
       Glovo garde jusqu'à son versement. */
    const later = of((opening ? [{ label: L('En chèques pas encore encaissés', 'In cheques not cashed yet', 'شيكات باقي ما تخلصوش'), cents: cheques }] : [])
      .concat(((m.platforms && m.platforms.waiting) || []).map((x) => ({ label: L(`Chez ${pfName(x)}, versement le ${dm(x.at)}`, `With ${pfName(x)}, payout on ${dm(x.at)}`, `عند ${pfName(x)}، التحويل ${dm(x.at)}`), cents: x.inPeriod }))));

    /* Le loyer et les salaires du mois se divisent par ses jours (_overheads.js) :
       la part de la période sort ici, la note dit le mois et le nombre de jours. */
    let perDay = '';
    try { const p = m.perDay; perDay = p ? window.KiwiCharges.perDayText({ ...p, fixed: p.fixed / 100, staff: p.staff / 100, perDay: p.cents / 100 }, m.today) : ''; } catch (_) { perDay = ''; }
    const float = cap
      ? L('Kiwi compte vos achats avec vos prix d’achat. L’argent que vous avez mis, les prêts, ce que vous avez repris et la marchandise en route viennent de « Argent du patron ».',
        'Kiwi works out purchases from your purchase prices. Money you put in, loans, what you took out and goods on the way come from “Owner’s money”.',
        'Kiwi كيحسب الشرا بثمن الشراء ديالك. الفلوس اللي حطيتي، السلف، اللي خديتي والسلعة اللي فالطريق جايين من « فلوس مول المحل ».')
      : L('Votre fonds de caisse de départ et l’argent que vous avez apporté ne sont pas comptés : Kiwi ne les connaît pas.',
        'Your starting float and any money you put in yourself are not counted: Kiwi does not know them.',
        'الفلوس اللي بديتي بيها والفلوس اللي زدتي من جيبك ما محسوبينش : Kiwi ما كيعرفهومش.');
    const goods = of([
      { label: L('Marchandise vendue, au prix d’achat', 'Goods sold, at purchase price', 'السلعة المبيوعة بثمن الشراء'), cents: m.goodsSold },
      { label: L('Stock acheté, encore en magasin', 'Stock bought, still in the shop', 'سلعة مشرية باقية فالمحل'), cents: m.stockBought || 0 },
      { label: L('Marchandise payée, en route', 'Goods paid, on the way', 'سلعة مخلصة، فالطريق'), cents: m.enRoute || 0 },
      { label: L('Marchandise achetée, ni vendue ni en stock', 'Goods bought, neither sold nor in stock', 'سلعة مشرية لا تباعت لا فالمخزون'), cents: m.unexplained || 0 }]);
    const load = of([{ label: L('Salaires', 'Salaries', 'الأجور'), cents: m.staff || 0 }, { label: L('Charges fixes', 'Fixed costs', 'المصاريف الثابتة'), cents: m.fixed || 0 }]);
    const other = of((m.others || m.expenses || []).map((x) => ({ label: catName(x.cat), cents: x.cents })));
    const own = cap ? of([{ label: L('Repris par vous', 'Taken out by you', 'اللي خديتي ليك'), cents: cap.draw }, { label: L('Prêt remboursé', 'Loan repaid', 'السلف اللي ترجع'), cents: cap.repay }]) : [];
    const sinks = of([
      { k: 'goods', label: L('Marchandise', 'Goods', 'السلعة'), kids: goods, notes: [
        opening ? L('La période part de votre première vente : tout le stock d’aujourd’hui a été acheté pendant cette période.',
          'This period starts at your first sale: all of today’s stock was bought during it.',
          'هاد الفترة كتبدا من أول بيعة : كل السلعة اللي فالمخزون اليوم تشرات فهاد الفترة.')
          : L('Sur cette période, Kiwi compte que vous avez racheté ce que vous avez vendu, à vos prix d’achat.',
            'For this period, Kiwi counts that you bought back what you sold, at your purchase prices.',
            'فهاد الفترة، Kiwi كيحسب بلي عاودتي شريتي داكشي اللي بعتي، بثمن الشراء ديالك.'),
        m.supplierPaid ? L(`Vos paiements aux fournisseurs (${mad(m.supplierPaid)}) sont comptés ici une seule fois, pas dans les dépenses.`,
          `Your payments to suppliers (${mad(m.supplierPaid)}) are counted here once, not in expenses.`,
          `اللي خلصتي للموردين (${mad(m.supplierPaid)}) محسوب هنا مرة وحدة، ماشي فالمصاريف.`) : ''],
      link: link(['inventory', 'stock'], L('Voir l’inventaire', 'See the inventory', 'شوف المخزون')) },
      { k: 'load', label: L('Salaires et charges fixes', 'Salaries and fixed costs', 'الأجور والمصاريف الثابتة') + (m.oneDay ? L(', part du jour', ', one day’s share', '، حصة النهار') : ''), kids: load, notes: [perDay],
        link: link(['expenses'], L('Voir les charges fixes', 'See the fixed costs', 'شوف المصاريف الثابتة')) + link(['equipe'], L('Voir l’équipe', 'See the team', 'شوف الفريق')) },
      { k: 'other', label: L('Dépenses', 'Expenses', 'المصاريف'), kids: other, link: link(['expenses'], L('Voir les dépenses', 'See the expenses', 'شوف المصاريف')) },
      { k: 'own', label: L('Repris par vous et prêt remboursé', 'Taken out by you and loan repaid', 'اللي خديتي والسلف اللي ترجع'), kids: own,
        notes: [L('Ce n’est ni une dépense ni une perte : c’est votre argent qui sort.', 'This is neither an expense nor a loss: it is your own money going out.', 'هادي ماشي مصاريف وماشي خسارة : فلوسك اللي خرجات.')] },
      { k: 'back', label: L('Remboursements, au-delà des ventes', 'Refunds, beyond sales', 'الترجيعات، فوق المبيعات'), kids: of([{ label: L('Ventes nettes de la période', 'Net sales of the period', 'المبيعات الصافية ديال الفترة'), cents: -m.sales }]),
        notes: [L('Vous avez remboursé plus que vous n’avez vendu sur cette période.', 'You refunded more than you sold in this period.', 'رجعتي للكليان كثر من اللي بعتي فهاد الفترة.')] },
    ].map((n) => ({ ...n, cents: sum(n.kids) }))).concat(m.cash > 0 ? [{ k: 'keep', keep: true, cents: m.cash, label: L('Ce qui vous reste', 'What you keep', 'اللي بقا ليك'), kids: later.length && sum(later) < m.cash ? [{ label: L('En caisse et en banque', 'In the till and the bank', 'فالصندوق والبنكة'), cents: m.cash - sum(later) }].concat(later) : [], notes: [
      L('Ce qui est entré, moins tout ce qui est sorti. C’est un calcul : comptez votre caisse et votre banque pour comparer.', 'What came in, minus everything that went out. It is a calculation: count your till and your bank to compare.', 'اللي دخل ناقص كل اللي خرج. هادا غير حساب : حسب الصندوق والبنكة باش تقارن.'), float] }] : []);

    /* Plus que les ventes à gauche : ce n'est plus seulement l'argent des ventes. */
    const title = entered.length > 1 ? L('Où est passé l’argent', 'Where the money went', 'فين مشات الفلوس') : L('Où est passé l’argent des ventes', 'Where the sales money went', 'فين مشات فلوس المبيعات');
    const out = sum(sinks) - Math.max(0, m.cash), bad = m.cash < 0;
    if (!sinks.length) return `<section class="kpg-card mn-card"><div class="mn-head"><div><h3>${esc(title)}</h3><p class="mn-say">${esc(L('Aucune vente ni dépense sur cette période.', 'No sales or expenses in this period.', 'حتى بيعة وحتى مصروف فهاد الفترة.'))}</p></div>${capBtn}</div></section>`;
    let say;
    if (!(base > 0)) say = esc(L('Aucune vente sur cette période.', 'No sales in this period.', 'حتى بيعة فهاد الفترة.'));
    else {
      const left = bad ? Math.round((100 * out) / base) : parts(sinks, 100)[sinks.length - 1], B = (n) => `<b>${n}</b>`;
      if (bad) say = onlySales && !sinks.some((n) => n.k === 'own') ? L(`Pour 100 MAD vendus, vos coûts atteignent ${B(left + ' MAD')}.`, `For every 100 MAD sold, your costs reach ${B(left + ' MAD')}.`, `على كل 100 درهم مبيعات، المصاريف وصلات ${B(left + ' درهم')}.`)
        : L(`Pour 100 MAD entrés dans le commerce, ${B(left + ' MAD')} sont sortis.`, `For every 100 MAD that came into the business, ${B(left + ' MAD')} went out.`, `على كل 100 درهم دخلات للمحل، خرجات ${B(left + ' درهم')}.`);
      else if (!m.cash) say = L('Tout ce qui est entré est ressorti.', 'Everything that came in went out again.', 'كل اللي دخل خرج.');
      else { const n = left < 1 ? L('moins de 1', 'less than 1', 'قل من 1') : left; say = onlySales ? L(`Sur 100 MAD vendus, il vous en reste ${B(n)}.`, `Out of every 100 MAD sold, you keep ${B(n)}.`, `من كل 100 درهم مبيعات، كتبقى ليك ${B(n)}.`)
        : L(`Sur 100 MAD entrés dans le commerce, il en reste ${B(n)}.`, `Out of every 100 MAD that came in, ${B(n)} are left.`, `من كل 100 درهم دخلات للمحل، بقات ${B(n)}.`); }
    }
    const cover = d.totals && d.totals.cur ? d.totals.cur.costCoverage : null;
    const sig = [m.sales, m.cash, out].join(), go = sig !== drawn; drawn = sig;
    return `<section class="kpg-card mn-card${go ? ' mn-go' : ''}${sinks.some((n) => n.k === open) ? ' mn-lit' : ''}">
      <div class="mn-head"><div><h3>${esc(title)}</h3><p class="mn-q">${esc(bad ? L('Il manque', 'You are short by', 'خاصك') : L('Il devrait vous rester', 'You should have left', 'خاصو يكون باقي ليك'))}</p>
        <b class="mn-n${bad ? ' bad' : ''}" data-mn-left="${m.cash}">${num(Math.abs(m.cash))}</b><p class="mn-say">${say}</p></div>${capBtn}</div>
      ${flow(sources, sinks, base, onlySales || !cap ? L('Vos ventes s’arrêtent ici', 'Your sales stop here', 'المبيعات كتوقف هنا') : L('L’argent entré s’arrête ici', 'Money in stops here', 'اللي دخل كيوقف هنا'),
        onlySales ? L(' MAD vendus', ' MAD sold', ' درهم مبيعات') : L(' MAD entrés', ' MAD that came in', ' درهم دخلات'))}
      ${m.unexplained ? todo(L(`${mad(m.unexplained)} de marchandise à vérifier : achetée, mais ni vendue ni en stock (perdue, offerte ou pas saisie).`, `${mad(m.unexplained)} of goods to check: bought, but neither sold nor in stock (lost, given away or not entered).`, `${mad(m.unexplained)} ديال السلعة خاصها تتراجع : مشرية، لا تباعت لا فالمخزون (ضاعت، تعطات ولا ما تدخلاتش).`), stockLink()) : ''}
      ${cover != null && cover < 99.5 ? todo(L(`Prix d’achat connus sur ${V().pctTxt(cover)} des ventes seulement : il vous reste sans doute moins que ce chiffre.`, `Purchase prices known on only ${V().pctTxt(cover)} of sales: you probably have less left than this.`, `ثمن الشراء معروف غير على ${V().pctTxt(cover)} من المبيعات : غالبا بقا ليك قل من هاد الرقم.`), link(['inventory', 'recipes', 'menu', 'stock'], L('Compléter les prix', 'Complete the prices', 'كمل الأثمنة'))) : ''}
      ${bad ? `<p class="rp-note">${esc(float)}</p>` : ''}
    </section>`;
  }

  /* 2. Valeur de votre commerce : une somme, pas un mouvement. Donc une barre
     de ce qui la compose, puis le compte de ce que le commerce a rapporté. */
  function valueCard(m) {
    const st = m.stock || { cents: 0, units: 0, unpriced: 0 }, owed = m.owed || { cents: 0 }, cap = m.capital, known = m.value != null;
    const units = st.units ? L(`${st.units} pièces, au prix d’achat`, `${st.units} pieces, at purchase price`, `${st.units} قطعة، بثمن الشراء`) : L('Au prix d’achat', 'At purchase price', 'بثمن الشراء');
    const owedRow = { o: .3, label: L('On vous doit', 'Owed to you', 'الكريدي اللي عند الناس'), cents: owed.cents, sub: owed.platforms && owed.platforms === owed.cents ? L('Chez les plateformes de livraison, pas encore versé', 'With delivery platforms, not paid out yet', 'عند منصات التوصيل، باقي ما تحول')
      : owed.platforms ? L('Livraisons, plateformes et chèques pas encore encaissés', 'Deliveries, platforms and cheques not cashed yet', 'توصيلات ومنصات وشيكات باقي ما تخلصوش') : L('Livraisons et chèques pas encore encaissés', 'Deliveries and cheques not cashed yet', 'توصيلات وشيكات باقي ما تخلصوش') };
    const stockRow = { o: .7, label: L('Stock', 'Stock', 'المخزون'), cents: st.cents, sub: units };
    const list = known ? [{ o: 1, label: L('Ce qui vous reste', 'What you keep', 'اللي بقا ليك'), cents: m.cash - (owed.inCash || 0), sub: m.cash < 0 ? L('Il est sorti plus que ce qui est entré', 'More went out than came in', 'خرج كثر من اللي دخل') : L('Ce qui devrait être en caisse et en banque', 'What should be in the till and the bank', 'اللي خاصو يكون فالصندوق والبنكة') },
      stockRow, { o: .48, label: L('Marchandise en route', 'Goods on the way', 'سلعة فالطريق'), cents: m.enRoute || 0, sub: L('Payée, pas encore arrivée', 'Paid, not here yet', 'مخلصة، باقي ما وصلات') }, owedRow] : [stockRow, owedRow];
    const shown = list.filter((x) => x.cents), T = shown.reduce((t, x) => t + Math.abs(x.cents), 0);
    const style = (x) => `--c:var(${x.cents < 0 ? '--mn-bad' : '--mn-keep'});--o:${x.o}`;
    const bar = known && T && shown.every((x) => x.cents > 0) ? `<div class="mn-bar" aria-hidden="true">${shown.map((x) => `<i style="--w:${((100 * Math.abs(x.cents)) / T).toFixed(2)};${style(x)}"></i>`).join('')}</div>` : '';
    const rows = `<div class="mn-parts">${(shown.length ? shown : list).map((x) => `<div class="mn-row" style="${style(x)}"><span>${esc(x.label)}<small>${esc(x.sub)}</small></span><b>${x.cents < 0 ? '−' : ''}${num(Math.abs(x.cents))}</b></div>`).join('')}</div>`;
    const head = known ? `<div class="mn-head"><div><h3>${esc(L('Valeur de votre commerce', 'Value of your shop', 'قيمة المحل ديالك'))}</h3><p class="mn-q">${esc(L('Ce que vous possédez aujourd’hui', 'What you own today', 'اللي عندك اليوم'))}</p><b class="mn-n${m.value < 0 ? ' bad' : ''}">${m.value < 0 ? '−' : ''}${num(Math.abs(m.value))}</b></div></div>`
      : `<div class="mn-head"><div><h3 style="margin-bottom:6px">${esc(L('Valeur de votre commerce', 'Value of your shop', 'قيمة المحل ديالك'))}</h3><p class="mn-say">${esc(m.opened === '' ? L('Kiwi la calcule pendant les treize premiers mois d’un commerce.', 'Kiwi works it out during a shop’s first thirteen months.', 'Kiwi كيحسبها فأول تلطاشر شهر ديال المحل.') : L('Elle se calcule depuis votre première vente.', 'It is worked out from your first sale.', 'كتحسب من أول بيعة.'))}</p></div>${m.opened ? `<button type="button" class="kb sm" data-action="rp-since" data-arg="${esc(m.opened)}">${esc(L('Voir depuis l’ouverture', 'See since opening', 'شوف من نهار تحل'))}</button>` : ''}</div>`;
    /* Gagné ou perdu depuis l'ouverture : la valeur moins ce que le patron a
       mis (net) et le prêt qui reste (_reports-capital.js). */
    let result = '';
    if (known && cap && m.result != null) {
      const net = cap.own - cap.draw, r = m.result, line = (t, c, cls) => `<div class="${cls || ''}"><span>${esc(t)}</span><b class="${cls && c < 0 ? 'bad' : ''}">${c < 0 ? '−' : cls ? '+' : ''}${num(Math.abs(c))}</b></div>`;
      result = cap.own || cap.loan ? `<div class="mn-sum">${line(L('Votre commerce vaut', 'Your business is worth', 'المحل ديالك كيسوا'), m.value)}${net ? line(net > 0 ? L('Argent mis par vous, moins ce que vous avez repris', 'Money you put in, less what you took out', 'الفلوس اللي حطيتي ناقص اللي خديتي') : L('Repris par vous, en plus de ce que vous y avez mis', 'Taken out by you, beyond what you put in', 'اللي خديتي زيادة على اللي حطيتي'), net > 0 ? -net : -net) : ''}${cap.debt ? line(L('Prêt à rembourser', 'Loan to repay', 'السلف اللي باقي'), -cap.debt) : ''}${line(r < 0 ? L('Perdu depuis l’ouverture', 'Lost since opening', 'الخسارة من نهار تحل') : L('Gagné depuis l’ouverture', 'Made since opening', 'الربح من نهار تحل'), r, 'tot')}</div>`
        : todo(L('Ajoutez l’argent mis au départ dans « Argent du patron » : Kiwi dira si le commerce a gagné ou perdu depuis l’ouverture.', 'Add the money put in at the start in “Owner’s money”: Kiwi will tell whether the business has made or lost money since it opened.', 'زيد ف« فلوس مول المحل » الفلوس اللي بديتي بيها : Kiwi غادي يقول ليك واش المحل ربح ولا خسر من نهار تحل.'));
    }
    const unpriced = st.unpriced ? todo(L(`${st.unpriced} pièce(s) en stock sans prix d’achat ne sont pas comptées.`, `${st.unpriced} piece(s) in stock without a purchase price are not counted.`, `${st.unpriced} قطعة فالمخزون بلا ثمن الشراء ما محسوباش.`), stockLink()) : '';
    return `<section class="kpg-card mn-card">${head}${bar}${rows}${result}${unpriced}</section>`;
  }

  /* Toucher une ligne ou son ruban ouvre la famille ; la survoler l'éclaire. */
  function light(card, k) {
    card.classList.toggle('mn-lit', !!k);
    card.querySelectorAll('[data-mn-k]').forEach((e) => e.classList.toggle('lit', !!k && e.dataset.mnK === k));
  }
  function toggle(card, k) {
    open = open === k ? '' : k;
    card.querySelectorAll('[data-mn-row]').forEach((b) => {
      const on = b.dataset.mnK === open;
      b.setAttribute('aria-expanded', String(on));
      document.getElementById(b.getAttribute('aria-controls')).hidden = !on;
    });
    light(card, open);
  }
  const hit = (e) => { const t = e.target && e.target.closest && e.target.closest('.mn-card [data-mn-k]'); return t ? [t.closest('.mn-card'), t.dataset.mnK] : null; };
  document.addEventListener('click', (e) => { const h = hit(e); if (h) toggle(h[0], h[1]); });
  document.addEventListener('pointerdown', (e) => { if (!hit(e)) held = ''; });
  document.addEventListener('pointerover', (e) => { if (e.pointerType === 'touch') return; const h = hit(e); if (h) light(h[0], h[1]); });
  document.addEventListener('pointerout', (e) => { const h = hit(e); if (h && !hit({ target: e.relatedTarget })) light(h[0], open); });
  document.addEventListener('focusin', (e) => { const h = hit(e); held = h ? h[1] : ''; if (h) light(h[0], h[1]); });
  document.addEventListener('focusout', (e) => { const h = hit(e); if (h) light(h[0], open); });
  document.addEventListener('keydown', (e) => {
    const t = e.target && e.target.closest ? e.target : null, kids = t && e.key === 'Escape' && t.closest('.mn-kids');
    if (kids) { const own = document.querySelector(`[aria-controls="${kids.id}"]`); toggle(kids.closest('.mn-card'), open); own.focus(); e.stopPropagation(); return; }
    const b = t && t.closest('[data-mn-row]');
    if (!b) return;
    const card = b.closest('.mn-card'), all = [...card.querySelectorAll('[data-mn-row]')], i = all.indexOf(b);
    if (e.key === 'Escape' && open) { toggle(card, open); e.stopPropagation(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const to = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (to) { e.preventDefault(); to.focus(); }
    }
  });

  window.KiwiReportMoney = { render, catName, parts, styles: () => CSS + PRINT };
})();
