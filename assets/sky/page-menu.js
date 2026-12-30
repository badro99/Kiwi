/* Kiwi · the menu says what it brings, and a recipe what it costs (the owner's partner, 29 Dec 2026), under the living sky.
 * Above the dishes, what is on sale, what brings in the most, what is left of a sale and what nobody buys; on a dish, the word that
 * matters. « Recettes »: what the ingredients take of every 100 MAD sold, then a line for each dish that opens on what goes into it.
 * Nothing is counted here: the sales come from « Analyse du menu » (page-dishes.js, event kiwi:menu-figures, for the owner alone), a
 * cost from the recipes (KiwiRestaurantRecipes) and the purchase prices (KiwiCost), as in today's page. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$ } = L.api, S = window.KiwiSkyDrawing, esc = S.esc, root = document.documentElement;
  const W = {
    fr: { on: 'En vente', onU: 'articles', secs: '{n} sections', sec1: '1 section', out: '{n} épuisés', out1: '1 épuisé', best: 'Rapporte le plus', bestS: '{n}, sur 30 jours', avg: 'Marge moyenne', avgS: 'une fois les ingrédients payés', cold: 'Ne se vendent pas', coldU: 'articles', cold1U: 'article', and: '{a} et {n} autres', no: 'Ne se vend pas', none: 'Tout se vend', noneS: 'rien n’est resté sans vente en 30 jours',
      h: 'Sur 100 MAD vendus, vos ingrédients prennent', hS: 'sur les ventes des 30 derniers jours', done: 'Plats chiffrés', doneU: 'sur {n}', doneA: 'toute la carte', doneN: '{n} à compléter', keep: 'Vous laisse le plus', keepS: '{n}, à chaque vente', dear: 'Le plus cher à faire', dearS: '{n}, au prix de {p}', buy: 'Votre plus gros achat', buyS: '{n}, en 30 jours', goodsH: 'Où part l’argent de vos ingrédients', goodsS: 'Vos recettes, multipliées par 30 jours de ventes', inN: 'dans {n} plats', in1: 'dans 1 plat', todo: 'À compléter', todoS: 'Avec leur recette, Kiwi vous dit ce que ces plats vous laissent', no0: 'Pas encore de recette', no1: 'Il manque un prix ou une quantité', fill: 'Compléter',
      all: 'Ce que coûte chaque plat', sort: 'Classer', byCost: 'Coût', byLeft: 'Vous laisse', byMenu: 'Ordre de la carte', cost: 'Coûte', left: 'Vous laisse', goods: 'Ingrédients', vat: 'TVA', ing: '{n} ingrédients', ing1: '1 ingrédient', min: '{n} min', typed: 'Coût saisi, sans ingrédients', more: 'Voir {n} autres', nil: 'Aucun plat à ce nom', half: '{n} fait {p} du coût', half2: '{a} et {b} font {p} du coût', per: 'Pour une portion', sum: 'Coût de la portion', edit: 'Modifier la recette', add: 'Ajouter la recette', see: 'Prix et ventes', miss: 'prix manquant', prep: 'préparation', loss: 'Vous perdez' },
    en: { on: 'On sale', onU: 'items', secs: '{n} sections', sec1: '1 section', out: '{n} sold out', out1: '1 sold out', best: 'Brings in the most', bestS: '{n}, over 30 days', avg: 'Average margin', avgS: 'once the ingredients are paid', cold: 'Not selling', coldU: 'items', cold1U: 'item', and: '{a} and {n} more', no: 'Not selling', none: 'Everything sells', noneS: 'nothing went unsold in 30 days',
      h: 'Of every 100 MAD sold, your ingredients take', hS: 'on the sales of the last 30 days', done: 'Costed dishes', doneU: 'of {n}', doneA: 'the whole menu', doneN: '{n} to complete', keep: 'Leaves you the most', keepS: '{n}, on each sale', dear: 'Costs the most to make', dearS: '{n}, priced at {p}', buy: 'Your biggest purchase', buyS: '{n}, in 30 days', goodsH: 'Where the money for your ingredients goes', goodsS: 'Your recipes, times 30 days of sales', inN: 'in {n} dishes', in1: 'in 1 dish', todo: 'To complete', todoS: 'With their recipe, Kiwi tells you what these dishes leave you', no0: 'No recipe yet', no1: 'A price or a quantity is missing', fill: 'Complete',
      all: 'What each dish costs', sort: 'Sort', byCost: 'Cost', byLeft: 'Leaves you', byMenu: 'Menu order', cost: 'Costs', left: 'Leaves you', goods: 'Ingredients', vat: 'VAT', ing: '{n} ingredients', ing1: '1 ingredient', min: '{n} min', typed: 'Cost typed in, no ingredients', more: 'See {n} more', nil: 'No dish by that name', half: '{n} makes up {p} of the cost', half2: '{a} and {b} make up {p} of the cost', per: 'For one portion', sum: 'Cost of a portion', edit: 'Edit the recipe', add: 'Add the recipe', see: 'Price and sales', miss: 'price missing', prep: 'preparation', loss: 'You lose' },
    ar: { on: 'معروض للبيع', onU: 'صنفاً', secs: '{n} أقسام', sec1: 'قسم واحد', out: '{n} نفدت', out1: 'صنف واحد نفد', best: 'الأكثر ربحاً', bestS: '{n}، خلال 30 يوماً', avg: 'متوسط الهامش', avgS: 'بعد أداء ثمن المكونات', cold: 'لا تُباع', coldU: 'أصناف', cold1U: 'صنف', and: '{a} و{n} أخرى', no: 'لا يُباع', none: 'كل شيء يُباع', noneS: 'لم يبق شيء دون بيع خلال 30 يوماً',
      h: 'من كل 100 درهم مبيعات، تأخذ مكوناتك', hS: 'من مبيعات آخر 30 يوماً', done: 'أطباق محسوبة', doneU: 'من {n}', doneA: 'القائمة كلها', doneN: '{n} للإكمال', keep: 'يترك لك أكثر', keepS: '{n}، في كل بيع', dear: 'الأغلى تحضيراً', dearS: '{n}، بثمن {p}', buy: 'أكبر مشترياتك', buyS: '{n}، خلال 30 يوماً', goodsH: 'أين يذهب مال مكوناتك', goodsS: 'وصفاتك مضروبة في مبيعات 30 يوماً', inN: 'في {n} أطباق', in1: 'في طبق واحد', todo: 'للإكمال', todoS: 'مع وصفاتها يخبرك كيوي بما تتركه لك هذه الأطباق', no0: 'لا وصفة بعد', no1: 'ينقص ثمن أو كمية', fill: 'إكمال',
      all: 'كم يكلف كل طبق', sort: 'ترتيب', byCost: 'التكلفة', byLeft: 'ما يتركه لك', byMenu: 'ترتيب القائمة', cost: 'يكلف', left: 'يترك لك', goods: 'المكونات', vat: 'الضريبة', ing: '{n} مكونات', ing1: 'مكون واحد', min: '{n} د', typed: 'تكلفة مُدخلة، دون مكونات', more: 'عرض {n} أخرى', nil: 'لا طبق بهذا الاسم', half: '{n} يمثل {p} من التكلفة', half2: '{a} و{b} يمثلان {p} من التكلفة', per: 'لحصة واحدة', sum: 'تكلفة الحصة', edit: 'تعديل الوصفة', add: 'إضافة الوصفة', see: 'الثمن والمبيعات', miss: 'الثمن ناقص', prep: 'تحضير', loss: 'تخسر' }
  }, w = (k, v) => (W[root.lang] || W.fr)[k].replace(/\{(\w+)\}/g, (_, x) => (v && v[x] != null ? v[x] : ''));
  const LIM = 12; let K = null, by = 'cost', all = false, every = false, heard = false; const open = new Set();
  /* the sales of the last thirty days and the way Analyse du menu writes a figure; nothing for whoever is not the owner */
  const ask = () => { let f = null; document.dispatchEvent(new CustomEvent('kiwi:menu-figures', { detail: { take(x) { f = x; } } })); return f; };
  const Rec = () => window.KiwiRestaurantRecipes, nm = (t) => (window.KiwiSkyWords ? window.KiwiSkyWords(t) : t);

  /* ── the menu: four figures, and a word on the dishes that need one ── */
  const some = (N) => (N.length > 2 ? w('and', { a: K.at(N[0]), n: N.length - 1 }) : N.map(K.at).join(S.CM));
  /* there is enough to say something true: sales, and what most of them cost */
  const told = (q) => q.S.length > 0 && q.M.length > 0 && q.costed / q.sold >= .5;
  const four = (Q) => `<div class="mn-f">${Q.map((x) => `<${x.go ? `button type="button" ${x.go === 'avg' ? 'data-half="finance"' : `data-mn="${x.go}"`}` : 'div'} class="${x.go ? 'go' : ''}" data-key="${x.k}"><small>${esc(x.l)}${x.go ? S.ic('go') : ''}</small><b${/\d/.test(x.v) ? ` data-roll="${esc(x.v)}">` : ` class="t">${esc(x.v)}`}</b>${x.u ? `<i>${esc(x.u)}</i>` : ''}<span>${esc(x.s)}</span></${x.go ? 'button' : 'div'}>`).join('')}</div>`;
  function figures(M, D) {
    const q = K.q, top = q.M.slice().sort((a, b) => b.profit - a.profit)[0], cold = q.on.filter((x) => !x.qty && !x.off), out = q.on.filter((x) => x.off).length, n = D.length;
    return { top, cold, H: four([{ k: 'on', l: w('on'), v: K.num(q.on.length - out), u: w('onU'), s: [n ? w(n > 1 ? 'secs' : 'sec1', { n }) : '', out ? w(out > 1 ? 'out' : 'out1', { n: out }) : ''].filter(Boolean).join(S.CM), go: out ? 'out' : '' }, { k: 'best', l: w('best'), v: K.num(top.profit), u: K.unit(), s: w('bestS', { n: K.at(top.name) }), go: 'best' }, { k: 'avg', l: w('avg'), v: K.pc(q.left / q.net * 100), s: w('avgS'), go: 'avg' }, cold.length ? { k: 'cold', l: w('cold'), v: K.num(cold.length), u: w(cold.length > 1 ? 'coldU' : 'cold1U'), s: some(cold.map((x) => x.name)), go: 'cold' } : { k: 'cold', l: w('cold'), v: '0', s: w('noneS') }]) };
  }

  /* ── the recipes ── */
  function read() {
    const R = Rec(), B = R.panelBook ? R.panelBook() : R, C = window.KiwiCost, X = K.q.X.filter((x) => !x.item.formula);
    return R.reading(() => X.map((x) => { const r = B.get(x.item.id, x.item.name), has = !!r && (r.ingredients.length > 0 || r.totalCost > 0), m = has ? R.panelMetrics(x.item, r) : null, flat = m && m.costComplete ? null : C && C.of({ kind: 'menu', id: x.item.id, name: x.item.name }), c = m && m.costComplete ? m.theoreticalCost : !has && flat && flat.mad > 0 ? +flat.mad : null; return { ...x, r: has ? r : null, c, l: c == null || !(x.p > 0) ? null : K.net(x.p) - c }; }));
  }
  /* what goes into one portion, the dearest first */
  function inside(x) {
    const R = Rec(), n = Math.max(1, +x.r.portions || 1), I = x.r.ingredients.map((l) => { const i = R.ingredientInfo(l); return { n: nm(l.name), q: i.manual || !(l.qty > 0) ? '' : `${K.few(l.qty / n)}\u00a0${unit(i.recipeUnit || l.unit, l.qty / n)}`, v: i.lineCost == null ? null : i.lineCost / n, prep: !!i.prep }; }).sort((a, b) => (b.v == null) - (a.v == null) || b.v - a.v), sum = I.reduce((s, i) => s + (i.v || 0), 0), top = Math.max(...I.map((i) => i.v || 0), 0);
    const two = I.length > 2 && I[0].v != null && I[0].v < sum * .5 && I[1].v ? 2 : 1, head = I.length > 1 && sum > 0 && I[0].v != null && !I.some((i) => i.v == null) ? (two > 1 ? w('half2', { a: K.at(I[0].n), b: K.at(I[1].n), p: K.at(K.pc((I[0].v + I[1].v) / sum * 100)) }) : w('half', { n: K.at(I[0].n), p: K.at(K.pc(I[0].v / sum * 100)) })) : '';
    return `${head ? `<p class="s">${esc(head)}</p>` : ''}<h5>${w('per')}</h5><div class="rc-i">${I.map((i) => `<div><b>${esc(i.n)}</b><small>${[i.q && `<bdi>${esc(i.q)}</bdi>`, i.prep && w('prep')].filter(Boolean).join(S.CM)}</small><i><i style="--p:${(top ? (i.v || 0) / top : 0).toFixed(4)}"></i></i>${i.v == null ? `<em>${w('miss')}</em>` : `<strong>${S.money(K.dh(i.v))}</strong>`}</div>`).join('')}</div>`;
  }
  /* where the money of the ingredients goes: each recipe times what was sold of it, the preparations taken apart */
  function spent(X) {
    const R = Rec(), G = new Map(), put = (k, n, v, x) => { const g = G.get(k) || { n, v: 0, D: new Set() }; g.v += v; g.D.add(x.id); G.set(k, g); }, I = new Map(R.inventory().map((s) => [String(s.id), s]));
    R.reading(() => X.forEach((x) => { if (!x.r || !(x.pricedQty > 0) || x.c == null || x.r.totalCost > 0) return; const n = Math.max(1, +x.r.portions || 1); Object.entries(R.usagePerPortion(x.r)).forEach(([id, q]) => { const s = I.get(id); if (s && s.costPerUnit > 0) put(id, s.name, q * s.costPerUnit * x.pricedQty, x); }); x.r.ingredients.forEach((l) => { if (l.price != null) put('=' + l.name, l.name, l.price / n * x.pricedQty, x); }); }));
    return [...G.values()].sort((a, b) => b.v - a.v);
  }
  /* a unit is written as the shop writes it; the pieces of a dish are counted, not named */
  const UNIT = { 'unité': { fr: ['pièce', 'pièces'], en: ['piece', 'pieces'], ar: ['قطعة', 'قطع'] }, botte: { fr: ['botte', 'bottes'], en: ['bunch', 'bunches'], ar: ['ربطة', 'ربطات'] }, paquet: { fr: ['paquet', 'paquets'], en: ['pack', 'packs'], ar: ['علبة', 'علب'] } };
  const unit = (u, n) => { const x = UNIT[u]; return x ? (x[root.lang] || x.fr)[n >= 2 ? 1 : 0] : u; };
  const sub = (x) => (x.r && x.r.ingredients.length ? [w(x.r.ingredients.length > 1 ? 'ing' : 'ing1', { n: x.r.ingredients.length }), x.r.prepMinutes ? w('min', { n: x.r.prepMinutes }) : ''].filter(Boolean).join(S.CM) : w('typed'));
  function row(x) {
    const on = open.has(x.id), full = x.r && x.r.ingredients.length;
    return `<div class="ds-r rc${on ? ' on' : ''}" data-key="${esc(x.id)}"><button type="button" class="f" data-mn="row" data-id="${esc(x.id)}" aria-expanded="${on}">${K.face(x)}<span class="n"><b>${esc(x.name)}</b><small>${esc(sub(x))}</small></span>${K.bar(x) || '<span></span>'}<strong>${S.money(K.dh(x.c))}</strong><strong class="o${x.l < 0 ? ' dn' : ''}">${x.l == null ? '' : S.money(K.mad(x.l))}</strong>${S.ic('down')}</button>${on ? `<div class="in" data-key="in">${full ? inside(x) : ''}<footer><button type="button" class="ns-l k" data-mn="recipe" data-id="${esc(x.id)}"><span>${w(full ? 'edit' : 'add')}</span></button><button type="button" class="ns-l" data-mn="see" data-id="${esc(x.id)}"><span>${w('see')}</span></button></footer></div>` : ''}</div>`;
  }
  const KEY = { cost: (a, b) => b.c - a.c, left: (a, b) => (b.l == null ? -1e9 : b.l) - (a.l == null ? -1e9 : a.l), menu: () => 0 };
  function recipes(M, a) {
    const X = read(); if (!X.length) return null; const O = [], q = K.q, F = L.api.blocks ? find(M) : null, say = F && String(F.v || '').trim(), hit = (x) => !say || flat(x.name).includes(flat(say)), done = X.filter((x) => x.c != null), blind = X.filter((x) => x.c == null), sold = done.filter((x) => x.qty > 0 && x.l != null), keep = sold.slice().sort((x, y) => y.l - x.l)[0], dear = done.slice().sort((x, y) => y.c - x.c)[0], Z0 = spent(done);
    const H = [{ k: 'done', l: w('done'), v: K.num(done.length), u: w('doneU', { n: X.length }), d: blind.length ? w('doneN', { n: blind.length }) : w('doneA') }]; if (keep) H.push({ l: w('keep'), v: K.num(keep.l), u: K.unit(), d: w('keepS', { n: K.at(keep.name) }) }); if (dear && dear.c > 0) H.push({ l: w('dear'), v: K.num(dear.c), u: K.unit(), d: w('dearS', { n: K.at(dear.name), p: K.at(K.mad(dear.p)) }) });
    if (Z0.length > 1) H.push({ l: w('buy'), v: K.num(Z0[0].v), u: K.unit(), d: w('buyS', { n: K.at(nm(Z0[0].n)) }) });
    if (q.costed > 0 && q.costed / q.sold >= .5) H.unshift({ l: w('h'), v: K.num(q.cost / q.costed * 100), u: K.unit(), d: w('hS') }); O.push(a.hero({ L: H }));
    const B = blind.filter(hit); if (B.length) O.push(['todo', 'section', 'rs-sec', `<header class="ns-h"><div><h3>${w('todo')}</h3><p>${w('todoS')}</p></div></header><div class="lv-rows">${B.slice(0, all ? 1e9 : LIM).map((x) => `<div class="lv-row rc-t" data-key="${esc(x.id)}">${K.face(x)}<span class="lv-w"><b>${esc(x.name)}</b><small>${w(x.r ? 'no1' : 'no0')}</small></span><span class="lv-do"><button type="button" class="ns-l" data-mn="recipe" data-id="${esc(x.id)}"><span>${w('fill')}</span></button></span></div>`).join('')}</div>`]);
    if (done.length) { const V = done.filter(hit).sort(KEY[by]), n = all || say || V.length <= LIM + 5 ? V.length : LIM, Z = [...V.slice(0, n), ...V.slice(n).filter((x) => open.has(x.id))];
      O.push(['all', 'section', 'rs-sec', `<header class="ns-h"><div><h3>${w('all')}</h3></div><div class="lv-tools">${F ? a.D.find(F) : ''}<div class="sk-mode op-per" data-lens-demo role="group" aria-label="${w('sort')}">${[['cost', 'byCost'], ['left', 'byLeft'], ['menu', 'byMenu']].map(([k, t]) => `<button type="button" data-lens-item class="${k === by ? 'on' : ''}" data-mn="by" data-by="${k}" aria-pressed="${k === by}">${w(t)}</button>`).join('')}</div></div></header>${Z.length ? `<div class="ds-k rc-k" aria-hidden="true"><p>${['goods', ...(K.taxed() ? ['vat'] : []), 'left'].map((k) => `<span class="mg-${k}">${w(k)}</span>`).join('')}</p><span class="${by === 'cost' ? 'is' : ''}">${w('cost')}</span><span class="${by === 'left' ? 'is' : ''}">${w('left')}</span></div>` : `<p class="rs-note">${w('nil')}</p>`}<div class="ds-l">${Z.map(row).join('')}</div>${V.length > Z.length ? `<div class="ns-c"><button type="button" class="ns-l" data-mn="rest"><span>${w('more', { n: V.length - Z.length })}</span></button></div>` : ''}`]); }
    if (Z0.length > 3 && !say) { const n = every || Z0.length < 10 ? Z0.length : 6; O.push(['goods', 'section', 'rs-sec', `<header class="ns-h"><div><h3>${w('goodsH')}</h3><p>${w('goodsS')}</p></div></header><div class="ds-s">${a.D.rows({ bars: true, L: Z0.slice(0, n).map((g) => ({ t: nm(g.n), s: [w(g.D.size > 1 ? 'inN' : 'in1', { n: g.D.size })], b: [], n: [K.mad(g.v)], p: g.v / Z0[0].v, acts: [], f: [] })) })}</div>${Z0.length > n ? `<div class="ns-c"><button type="button" class="ns-l" data-mn="every"><span>${w('more', { n: Z0.length - n })}</span></button></div>` : ''}`]); }
    return O;
  }
  const flat = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  /* the search field of today's page, wherever it was put */
  const find = (M) => { const go = (L0) => { for (const b of L0 || []) { if (b.k === 'find') return b; const x = go(b.L) || go(b.tools); if (x) return x; } return null; }; return go(M.L.filter((b) => b && typeof b === 'object')); };

  const tab = (M) => { const b = $('[data-action="rmw-tab"][aria-selected="true"]', M.el || document); return b ? b.dataset.tab : ''; };
  const was = L.page('menu', { leave() { K = null; open.clear(); all = every = false; }, compose(M, a) {
    const t = tab(M); K = ask(); /* a cost typed elsewhere is said here at once */ if (!heard && window.KiwiCost && window.KiwiCost.subscribe) { heard = true; window.KiwiCost.subscribe(() => { if (K) L.refresh(); }); } /* the figures say how many dishes there are: the line under the title would say it again, and its going from one tab to the next would move them all */ if (K && told(K.q)) M.facts = [];
    if (K && t === 'recipes' && Rec() && Rec().reading) { const i = M.L.findIndex((b) => b.k === 'card'), O = recipes(M, a); if (O) return [...O, ...M.L.slice(i + 1).map((b) => a.sec(b))]; }
    const D = M.L.flatMap((b) => (b.k === 'card' ? b.L.filter((x) => x.k === 'dishes') : [])), f = K && t === 'menu' && D.length && told(K.q) ? figures(M, window.KiwiMenuStore.categories ? window.KiwiMenuStore.categories().filter((c) => K.q.on.some((x) => x.item.catId === c.id)) : D) : null;
    if (f) { const no = new Set(f.cold.map((x) => x.id)); D.forEach((s) => s.L.forEach((x) => { if (no.has(x.id)) x.tag = { t: w('no'), c: 'warn' }; else if (x.id === f.top.id) x.tag = { t: w('best'), c: 'good' }; })); }
    const O = was.compose(M, a); return f && O ? [['figs', 'div', 'mn', f.H], ...O] : O;
  } });

  /* ── presses ── */
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-mn]'), h = b && b.closest('.sk-own[data-own="menu"]'); if (!h || !K) return; const k = b.dataset.mn, id = b.dataset.id, now = L.now;
    if (k === 'row') { const r = b.parentElement; S.unfold(r, () => { if (!open.delete(id)) open.add(id); now(); }); if (open.has(id)) S.within(r); }
    else if (k === 'by') { if (by !== b.dataset.by) S.glide(h, '.ds-r', () => { by = b.dataset.by; now(); }); }
    else if (k === 'rest') S.glide(h, '.ds-r', () => { all = true; now(); });
    else if (k === 'every') { every = true; now(); }
    else if (k === 'recipe') { const f = window.Kiwi.handlers['rmw-recipe-edit']; if (f) f(b, id); }
    else if (k === 'see') K.show(b, id); else if (k === 'best') { const x = K.q.M.slice().sort((p, q) => q.profit - p.profit)[0]; if (x) K.show(b, x.id); }
    else if (k === 'cold') window.KiwiSkyTrip.open('products', 'low', b); else if (k === 'out') { const f = window.Kiwi.handlers['rmw-tab']; if (f) { f({ dataset: { tab: 'alerts' } }); now(); } }
  });
})();
