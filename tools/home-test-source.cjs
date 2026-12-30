/* Reassemble only live fragments before the older core offset proof runs. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
function metadata() { return JSON.parse(read('tools/fixtures/home-split/split.json')); }
function source() {
  const map = metadata(), fragments = new Map();
  for (const part of map.parts) {
    const text = read(part.file);
    if (!text.startsWith(part.prefix) || !text.endsWith(part.suffix)) throw new Error('Home wrapper changed: ' + part.name);
    for (const [i, f] of part.fragments.entries()) {
      const anchor = name => { const fn = text.indexOf('function ' + name + '('); return fn < 0 ? text.indexOf('const ' + name + ' =') : fn; };
      const start = anchor(f.name), end = i + 1 < part.fragments.length ? anchor(part.fragments[i + 1].name) : text.length - part.suffix.length;
      if (start < 0 || end < start) throw Error('Missing home fragment: ' + f.name);
      fragments.set(f.name, text.slice(start, end));
    }
  }
  return map.head + map.order.map(name => fragments.get(name)).join('') + map.tail;
}
function live() { return metadata().parts.map(p => read(p.file)).join('\n') + '\n' + read('assets/daterange/renderers.js'); }
/* 24 déc. 2026 · le jour de chaque vente, sans relire le fuseau et l'heure de bascule à chacune
 * (home-sale-days-test.mjs) : [maintenant, à la découpe]. */
const SINCE = [
  /* 31 déc. 2026 · l'exemple : une période en cours n'est plus comparée à des journées entières (home-demo-fair-test.mjs) ; en premier, car il touche des lignes déjà changées plus bas. */
  [`    /* Une période en cours s'arrête à cette heure : celle d'avant aussi, dans sa dernière journée. */
    const last = dr.shiftDay(day,-days), cut = day === dr.today() ? dr.dayBounds(last).from + (Date.now() - dr.dayBounds(day).from) : Infinity;
    let prior = soldOn(last).filter(r=>r.ts<=cut);
    for (let i = days + 1; i < days * 2; i++) prior = prior.concat(soldOn(dr.shiftDay(day,-i)));
`,
   `    let prior = [];
    for (let i = days; i < days * 2; i++) prior = prior.concat(soldOn(dr.shiftDay(day,-i)));
`],
  [`      revPrev = keys.map(key=>{ const was = dr.shiftDay(key,-days), all = soldOn(was); return sum(key === today ? all.filter(r=>r.ts<=dr.dayBounds(was).from + (Date.now() - dr.dayBounds(key).from)) : all); });
`,
   `      revPrev = keys.map(key=>sum(soldOn(dr.shiftDay(key,-days))));
`],
  ["hier: 'Dernières du service d’hier'", "hier: 'Dernières du service de hier'"],
  /* 30 déc. 2026 · les meilleures ventes rangées par montant, pour la page du ciel : les cinq plus vendus à l'unité cachaient un plat qui rapporte. */
  [`    const top = [...by.values()].sort((a, b) => b.revenue - a.revenue || b.qty - a.qty).slice(0, 6);   // les mêmes comptes, rangés par montant (assets/sky/sheet.js)
    return { rows, top, sales: sales.length, covered };
`,
   `    return { rows, sales: sales.length, covered };
`],
  [`    if (list) list._kiwiTop = real && real.top;
`,
   ``],
  /* 30 déc. 2026 · une période d'avant qui commence avant la première journée du commerce ne se compare pas (dashboard-money-properties-test.mjs). */
  [`      const base = currentWindow.from; prevFrom = previousWindow.from;
`,
   `      const base = currentWindow.from;
`],
  [`      const cut = end >= Date.now() ? previousStart + (end - start) : Infinity; prevFrom = previousStart;
`,
   `      const cut = end >= Date.now() ? previousStart + (end - start) : Infinity;
`],
  [`    /* Une période d'avant qui commence avant la première journée du commerce n'est pas une comparaison (sales-history.js, unborn). */
    const first = list.reduce((m, e) => (+e.ts > 0 && +e.ts < m ? +e.ts : m), Infinity);
    const hasPrev = prevTotal > 0 && merchantDayKey(first, __state.activeMerchantSlug()) <= merchantDayKey(prevFrom + 1, __state.activeMerchantSlug());
`,
   `    const hasPrev = prevTotal > 0;
`],
  [`    if (__state.realWindowStats(baseBounds[0], baseBounds[1])?.unborn) return null;   // le commerce n'était pas encore ouvert
`,
   ``],
  /* 30 déc. 2026 · « qu'hier à cette heure » s'arrête à la même minute (dashboard-money-properties-test.mjs). */
  [`      restingPrev = data.prevNow != null ? data.prevNow : (data.revPrev && lastIdx >= 0) ? (data.revPrev[lastIdx] || 0) : null;
`,
   `      restingPrev = (data.revPrev && lastIdx >= 0) ? (data.revPrev[lastIdx] || 0) : null;
`],
  [`total = 0, prevTotal = 0, prevNow = null, prevFrom = 0;
`,
   `total = 0, prevTotal = 0;
`],
  [`        /* « Qu'hier à cette heure » : la veille s'arrête à la même minute. La courbe ne connaît que des heures
         * entières ; à 14 h 05 elle menait hier jusqu'à 15 h, et une bonne journée passait pour mauvaise. */
        const cut = Math.min(previousWindow.to, previousWindow.from + Date.now() - base);
        prevNow = list.reduce((s, e) => s + (+e.ts >= previousWindow.from && +e.ts < cut ? (+e.amount || 0) : 0), 0);
`,
   ``],
  [`prevTotal: hasPrev ? prevTotal : null, prevNow: hasPrev ? prevNow : null,
`,
   `prevTotal: hasPrev ? prevTotal : null,
`],
  [`      const lBtn = side !== 'right'
`,
   `      const lBtn = side === 'left'
`],
  [`      const rBtn = side !== 'left'
`,
   `      const rBtn = side === 'right'
`],
  [`        + (solo ? monthCard(r.y, r.m, 'both') : monthCard(view.y, view.m, 'left') + monthCard(r.y, r.m, 'right'))
`,
   `        + monthCard(view.y, view.m, 'left') + monthCard(r.y, r.m, 'right')
`],
  [`    __state.dpEl = null;
    pop.dispatchEvent(new Event('kiwi:bye'));
    pop.classList.remove('open');
`,
   `    __state.dpEl = null;
    pop.classList.remove('open');
`],
  [`      if (apply) apply.disabled = !(selStart && (selEnd || sky));
`,
   `      if (apply) apply.disabled = !(selStart && selEnd);
`],
  [`          hint.textContent = selStart ? (sky && oneDay[lang]) || S.hintEnd : S.hintStart;
`,
   `          hint.textContent = selStart ? S.hintEnd : S.hintStart;
`],
  [`      if (e.target.closest('[data-drp-apply]') && selStart && (selEnd || sky)) {
        const from = selStart, to = selEnd || selStart;
        const go = () => { if (dayMode) options.onApply(__state.dateToIso(from)); else commitCustomRange(from, to); };
        /* Sous le ciel, le calendrier s'en va d'abord : sinon les barres bougeaient derrière lui. */
        if (sky && !matchMedia('(prefers-reduced-motion: reduce)').matches) { closeCustomPicker(); setTimeout(go, asSheet ? 200 : 130); return; }
        go();
        closeCustomPicker();
      }
`,
   `      if (e.target.closest('[data-drp-apply]') && selStart && selEnd) {
        if (dayMode) options.onApply(__state.dateToIso(selStart));
        else commitCustomRange(selStart, selEnd);
        closeCustomPicker();
      }
`],
  [`    /* Au téléphone, le ciel ne montre qu'un mois : le plus récent, où est aujourd'hui, et tout tient sans défiler. */
    const sky = !!document.documentElement?.dataset?.sky, solo = sky && asSheet;
    const oneDay = { fr: 'Ce jour, ou choisissez la fin', en: 'This day, or pick the end', ar: 'هذا اليوم، أو اختر النهاية' };
    const chev = (dir) => \`<span class="dr-icon dr-icon-\${dir === 'prev' ? 'prev' : 'next'}" aria-hidden="true"></span>\`;
`,
   `    const chev = (dir) => \`<span class="dr-icon dr-icon-\${dir === 'prev' ? 'prev' : 'next'}" aria-hidden="true"></span>\`;
`],
  /* 30 déc. 2026 · changer de période sans à-coup : les tickets de la démo lus sur place,
     et les chiffres cachés sous le ciel ne défilent plus. */
  [`/* Les tickets d'un jour, lus sur place : ici on ne fait que les additionner. */
const soldOn = (day) => { const clock = window.KiwiDemoClock; return clock.peek ? clock.peek(day) : clock.getDaySales(day); };

`, ``],
  [`function priorLedgerRows(range, selected, days, day) {
    const dr = window.KiwiDayReport;`,
   `function priorLedgerRows(range, selected, days, day) {
    const clock = window.KiwiDemoClock, dr = window.KiwiDayReport;`],
  [`      return soldOn(before).filter(r=>r.ts<=cut);`,
   `      return clock.getDaySales(before).filter(r=>r.ts<=cut);`],
  [`prior = prior.concat(soldOn(dr.shiftDay(day,-i)));`,
   `prior = prior.concat(clock.getDaySales(dr.shiftDay(day,-i)));`],
  [`const rows = days === 1 ? soldOn(selected) : Array.from({length:days},(_,i)=>soldOn(dr.shiftDay(day,-i))).flat();`,
   `const rows = days === 1 ? clock.getDaySales(selected) : pick ? Array.from({length:days},(_,i)=>clock.getDaySales(dr.shiftDay(day,-i))).flat() : clock.getSales(days);`],
  [`rev = keys.map(key=>sum(soldOn(key)));`,
   `rev = keys.map(key=>sum(clock.getDaySales(key)));`],
  [`revPrev = keys.map(key=>sum(soldOn(dr.shiftDay(key,-days))));`,
   `revPrev = keys.map(key=>sum(clock.getDaySales(dr.shiftDay(key,-days))));`],
  [`prior=soldOn(before), old=`,
   `prior=clock.getDaySales(before), old=`],
  [`    // Under the sky (assets/sky/) these figures are only read, never seen: rolling them, picture after
    // picture, woke every observer of the page while the bars were on their way.
    if (document.hidden || duration === 0 || document.documentElement.hasAttribute?.('data-sky') || window.matchMedia`,
   `    if (document.hidden || duration === 0 || window.matchMedia`],
  /* 29 déc. 2026 · la marge brute de la démo vient des tickets, comme dans Rapports. */
  [`      /* La marge des tickets eux-mêmes, celle que Rapports calcule : (HT moins le coût) sur le HT. */
      const worth = entries => { let ht = 0, cost = 0; entries.forEach(entry => (entry.lines || []).forEach(line => { ht += line.total / (1 + (line.taxRate || 0) / 100); cost += line.cost || 0; })); return {left:ht - cost, cost, pct:ht ? (ht - cost) / ht * 100 : null}; };
      const made = worth(rows), madeBefore = worth(prior);
`, ``],
  [`        ...(made.pct == null ? {} : {
          ...(shape.marge && {marge:{...shape.marge,value:Math.round(made.pct * 10) / 10,delta:madeBefore.pct == null ? null : Math.round((made.pct - madeBefore.pct) * 10) / 10}}),
          profit:{value:Math.round(made.left),unit:'MAD',fmt:'int',delta:pct(made.left,madeBefore.left)},
          cogs:{value:Math.round(made.cost),unit:'MAD',fmt:'int',delta:pct(made.cost,madeBefore.cost)}}),
`, ``],
  /* 29 déc. 2026 · une page du ciel peut demander un jour précis (la cloche, la recherche). */
  [`getDateRange, setDateRange, commitCustomRange, subscribe, tickLiveRevenue,`, `getDateRange, setDateRange, subscribe, tickLiveRevenue,`],
  /* 29 déc. 2026 · la photo du plat suit le ticket de la démo. */
  [`items:sale.lines.map(line => ({n:line.name, name:line.name, q:line.qty, qty:line.qty, p:line.price, price:line.price, total:line.total, photo:line.photo})),`, `items:sale.lines.map(line => ({n:line.name, name:line.name, q:line.qty, qty:line.qty, p:line.price, price:line.price, total:line.total})),`],
  /* 29 déc. 2026 · les tickets de la démo : une livraison n'a pas de table, un chèque se dit chèque. */
  [`      method:sale.method === 'card' ? 'visa' : sale.method === 'wallet' ? 'qr' : sale.method === 'cheque' ? 'cheque' : 'cash',
`, `      method:sale.method === 'card' ? 'visa' : sale.method === 'wallet' ? 'qr' : 'cash',
`],
  [`primary:sale.method === 'card' ? 'Visa' : sale.method === 'wallet' ? 'Kiwi Wallet QR' : sale.method === 'cheque' ? ({en:'Cheque',ar:'شيك'}[(window.KiwiI18n?.getLang?.() || 'fr')] || 'Chèque') : (`, `primary:sale.method === 'card' ? 'Visa' : sale.method === 'wallet' ? 'Kiwi Wallet QR' : (`],
  [`ctx:sale.customer + (sale.table ? ' · T' + sale.table : ''),`, `ctx:sale.customer + ' · T' + sale.table,`],
  /* 29 déc. 2026 · le panier moyen de la démo n'est plus arrondi avant de servir aux ventes nettes. */
  [`value: sim.cumTx ? sim.cumRevenue / sim.cumTx : data.panier.value }`, `value: sim.panierMoyen || data.panier.value }`],
  /* 29 déc. 2026 · la boutique de démonstration lit une période choisie sur ses vrais jours. */
  [`    return demoLedgerProjection(table, eff, shape, range === 'personnalise' ? __state.customRange : null);
`, `    return demoLedgerProjection(table, eff, shape);
`],
  [`function demoLedgerProjection(table, range, shape, pick) {`, `function demoLedgerProjection(table, range, shape) {`],
  [`    /* Une période choisie (pick) est lue sur SES jours, jamais sur les 7 ou 30 jours les plus proches. */
    const today = dr.today(), day = pick ? __state.dateToIso(pick.end) : today, base = range === 'septJours' ? 7 : range === 'trenteJours' ? 30 : 1;
    const days = pick ? __state.RANGE_DAYS.personnalise : base;
    if (pick && days === 1) range = day === today ? 'aujourdhui' : 'hier';
    const selected = range === 'hier' && !pick ? dr.shiftDay(day,-1) : day;
    const rows = days === 1 ? clock.getDaySales(selected) : pick ? Array.from({length:days},(_,i)=>clock.getDaySales(dr.shiftDay(day,-i))).flat() : clock.getSales(days);
`, `    const day = dr.today(), days = range === 'septJours' ? 7 : range === 'trenteJours' ? 30 : 1;
    const selected = range === 'hier' ? dr.shiftDay(day,-1) : day;
    const rows = days === 1 ? clock.getDaySales(selected) : clock.getSales(days);
`],
  [`    if (table === __state.goalByVenue) return {...shape,current:total,...(pick && {goal:Math.round(shape.goal/base*days)})};
`, `    if (table === __state.goalByVenue) return {...shape,current:total};
`],
  [`      const step = days <= 10 ? 1 : days <= 31 ? 5 : Math.ceil(days / 7);
      visibleXIdx = keys.map((_,i)=>i).filter(i=>i%step===0 || i===days-1);
      if (pick) cursor = {dayKeys:keys};
`, `      visibleXIdx = keys.map((_,i)=>i).filter(i=>days===7 || i%5===0 || i===days-1);
`],
  /* 29 déc. 2026 · sous le ciel (assets/sky/), un changement de dates dessine le grand chiffre d'abord puis les autres
   * blocs entre deux images, et le graphique publie ses journées : [maintenant, à la découpe]. */
  [`      value: restingVal, prevValue: restingPrev,
      /* Un vrai livre range chaque heure à sa FIN (24 points), la démo à sa borne (25). */
      own: !!__state.ownData(), dayKeys: isHourly ? null : (data.dayKeys || keysFromLabels(data.xLabels) || []).slice(),
`,
   `      value: restingVal, prevValue: restingPrev,
`],
  [`    fanOut(id);
`, `    __state.subscribers.forEach(fn => { try { fn(id); } catch (_) {} });
`],
  [`/* Sous le ciel (assets/sky/), le grand chiffre et ses barres d'abord, puis les autres
 * blocs un par un entre deux images : 40 000 ventes relues d'un trait figeaient la
 * page une demi-seconde au moment même où elle bouge. Un nouveau choix annule la suite.
 * La page ouverte sur laquelle on vient de choisir (fn.page) est servie tout de suite. */
let turn = 0;
function fanOut(id) {
    const all = [...__state.subscribers], call = fn => { try { fn(id); } catch (_) {} }, mine = ++turn;
    if (!document.documentElement.hasAttribute?.('data-sky')) return all.forEach(call);
    const first = fn => fn.page || /^render(RevChart|Hero|Goal)$/.test(fn.name);
    all.filter(first).forEach(call);
    const rest = all.filter(fn => !first(fn));
    const step = () => {
      if (mine !== turn) return;
      if (document.documentElement.dataset.sky === 'page') { setTimeout(step, 400); return; }   // une autre page est ouverte : l'accueil attend qu'on y revienne
      const t = performance.now();
      while (rest.length && performance.now() - t < 5) call(rest.shift());
      if (rest.length) requestAnimationFrame(() => setTimeout(step, 0));
    };
    requestAnimationFrame(() => setTimeout(step, 0));
  }

`, ''],
  [`    /* Les bornes des journées, lues une fois. Demander son jour à chaque vente relisait le fuseau et
       l'heure de bascule 10 000 fois : 0,4 s figée sur un téléphone à chaque « 30 jours ». */
    const out = new Array(days).fill(0), slug = __state.activeMerchantSlug(), startDay = merchantDayKey(start, slug);
    const edge = Array.from({ length: days + 1 }, (_, i) => __state.merchantDayBounds(__state.addMerchantDays(startDay, i), slug).from);
    list.forEach(e => {
      const ts = +e.ts || 0;
      if (ts < start || ts >= edge[days]) return;
      let i = Math.min(days - 1, Math.max(0, Math.floor((ts - edge[0]) / 864e5)));
      while (i > 0 && ts < edge[i]) i--;
      while (i < days - 1 && ts >= edge[i + 1]) i++;
      out[i] += (+e.amount || 0);
    });
`,
   `    const out = new Array(days).fill(0);
    const startDay = merchantDayKey(start, __state.activeMerchantSlug());
    list.forEach(e => {
      const ts = +e.ts || 0;
      if (ts >= start) {
        const day = merchantDayKey(ts, __state.activeMerchantSlug());
        const idx = Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(startDay + 'T00:00:00Z')) / 864e5);
        if (idx >= 0 && idx < days) out[idx] += (+e.amount || 0);
      }
    });
`],
  [`    let open = { from: 0, to: 0 };   // la journée de la vente précédente : son jour n'est redemandé qu'en la quittant
    __state.realSalesList().forEach((e) => {
      const ts = +e.ts || 0;
      if (ts < from || ts >= to || (ts >= open.from && ts < open.to)) return;
      const day = merchantDayKey(ts, slug);
      days.add(day); open = __state.merchantDayBounds(day, slug);
    });
`,
   `    __state.realSalesList().forEach((e) => {
      const ts = +e.ts || 0;
      if (ts >= from && ts < to) days.add(merchantDayKey(ts, slug));
    });
`],
  /* 25 déc. 2026 · une vraie rangée de l'accueil nomme le vrai moyen de paiement (plateforme, compte client, offert, avoir)
   * et mène à sa vente (sale-sheet-test.mjs) : [maintenant, à la découpe]. */
  ["          const chipInner = r.icon ? `<i data-icon=\"${r.icon}\" width=\"15\" height=\"15\" aria-hidden=\"true\"></i>` : (ICONS[r.method] || '');\n",
   "          const chipInner = ICONS[r.method] || '';\n"],
  ["credit: 'Crédit client', delivery: 'Livraison · à recevoir', sub: 'Vente encaissée', deliverySub: 'Vente enregistrée · non encaissée',\n        avoir: 'Avoir ou carte cadeau', avoirSub: 'Vente réglée', compte: 'Compte client', platform: 'Plateforme de livraison', platformSub: 'Réglée par la plateforme', complimentary: 'Offert', giftSub: 'Rien à encaisser', room: 'Note de chambre', other: 'Autre moyen' },",
   "credit: 'Crédit client', delivery: 'Livraison · à recevoir', sub: 'Vente encaissée', deliverySub: 'Vente enregistrée · non encaissée' },"],
  ["credit: 'Customer credit', delivery: 'Delivery · receivable', sub: 'Sale recorded', deliverySub: 'Sale recorded · unpaid',\n        avoir: 'Store credit or gift card', avoirSub: 'Sale paid', compte: 'Customer account', platform: 'Delivery platform', platformSub: 'Paid through the platform', complimentary: 'On the house', giftSub: 'Nothing to collect', room: 'Room bill', other: 'Another method' },",
   "credit: 'Customer credit', delivery: 'Delivery · receivable', sub: 'Sale recorded', deliverySub: 'Sale recorded · unpaid' },"],
  ["credit: 'دين العميل', delivery: 'توصيل · مبلغ مستحق', sub: 'عملية بيع مسجّلة', deliverySub: 'بيع مسجّل · غير محصّل',\n        avoir: 'رصيد أو بطاقة هدية', avoirSub: 'بيع مؤدّى', compte: 'حساب العميل', platform: 'منصة توصيل', platformSub: 'مؤدّى عبر المنصة', complimentary: 'مجاني', giftSub: 'لا شيء للتحصيل', room: 'حساب الغرفة', other: 'طريقة أخرى' },",
   "credit: 'دين العميل', delivery: 'توصيل · مبلغ مستحق', sub: 'عملية بيع مسجّلة', deliverySub: 'بيع مسجّل · غير محصّل' },"],
  ["transfer: 'qr', cheque: 'qr', split: 'cmi', credit: 'qr', delivery: 'qr' };\n    /* Le cadre neutre (celui du QR) avec le bon dessin : un code QR posé à côté de « Livraison » ou « Chèque » disait un paiement qui n'a pas eu lieu. */\n    const SIGN_FOR = { transfer: 'receipt', cheque: 'receipt', credit: 'redeem', delivery: 'local_shipping', platform: 'local_shipping', complimentary: 'redeem', compte: 'receipt', room: 'receipt' };\n    /* Un « crédit » est un avoir ou une carte cadeau qui PAIE en boutique, à la maison et au restaurant ; ailleurs (épicerie, pharmacie…) c'est la dette du client. */\n    const creditPays = /^(boutique|maison|restaurant|cafe|café)$/.test(String(window.KiwiVenue?.getVenueType?.() || '').toLowerCase());\n    /* Le nom de la plateforme chez ce commerçant (assets/delivery.js) : 595 commandes Glovo, Kooul et Yassir se lisaient « Carte bancaire ». */\n    const channels = { channels: [], isChannel: null, labelOf: null };\n    try { document.dispatchEvent(new CustomEvent('kiwi-sales-channels', { detail: channels })); } catch (_) { /* pas encore chargé : l'identifiant du canal suffit */ }\n    const platformName = (ch) => { const id = String(ch || '').toLowerCase().replace(/^pf(?=[a-z])/, ''); return (channels.labelOf && channels.labelOf(ch)) || (id && id !== 'refund' ? id.charAt(0).toUpperCase() + id.slice(1) : ''); };\n",
   "transfer: 'qr', cheque: 'qr', split: 'cmi', credit: 'qr', delivery: 'qr' };\n"],
  ["      const byAvoir = !isRefund && s.method === 'credit' && creditPays;\n      const toReceive = !isRefund && !byAvoir && (s.method === 'delivery' || s.method === 'compte' || s.method === 'credit');\n      const shown = toReceive || byAvoir ? Math.max(",
   "      const toReceive = !isRefund && (s.method === 'delivery' || s.method === 'credit');\n      const shown = toReceive ? Math.max("],
  ["        method: ICON_FOR[s.method] || 'qr', icon: ICON_FOR[s.method] && !SIGN_FOR[s.method] ? '' : SIGN_FOR[s.method] || 'receipt',\n        primary: isRefund ? (lang === 'en' ? 'Refund' : lang === 'ar' ? 'استرداد' : 'Remboursement') : byAvoir ? L.avoir : s.method === 'platform' ? platformName(s.channel) || L.platform : (L[s.method] || L.other),\n",
   "        method: ICON_FOR[s.method] || 'cmi',\n        primary: isRefund ? (lang === 'en' ? 'Refund' : lang === 'ar' ? 'استرداد' : 'Remboursement') : (L[s.method] || L.card),\n"],
  ["(toReceive ? L.deliverySub : byAvoir ? L.avoirSub : s.method === 'platform' ? L.platformSub : s.method === 'complimentary' ? L.giftSub : L.sub), flag:",
   "((s.method === 'delivery' || s.method === 'credit') ? L.deliverySub : L.sub), flag:"],
  ["        sale: String(s.cursor || s.saleId || s.id || s.ts || ''),   // la vraie vente derrière la rangée : sa fiche la relit (assets/sale-sheet.js)\n",
   "        saleId: String(s.id || ''),\n"],
  /* 25 déc. 2026 · les flèches suivent le sens de lecture (arabic-arrows-test.mjs) : dateRange.js, même jour. */
  ["ar: 'إدارة القائمة ←' }", "ar: 'إدارة القائمة →' }"],
  /* 25 déc. 2026 · la carte du stock : le seuil de chaque article, le vrai nombre d'articles bas, les décimales de la langue. */
  ["        const qty = (n, unit) => __state.escTxt((low.source === 'restaurant' && window.KiwiRestaurantStock?.text?.(n, unit)) || `${n} ${unit || ''}`);   // « 12,5 kg », « 3 bottes », dans la langue de la page\n",
   ""],
  ["          `<div class=\"s\">${(__state.STOCK_SUB_STR[lang] || __state.STOCK_SUB_STR.fr)(low.total ?? low.rows.length)}</div>` +\n",
   "          `<div class=\"s\">${(__state.STOCK_SUB_STR[lang] || __state.STOCK_SUB_STR.fr)(low.rows.length)}</div>` +\n"],
  ["              `<div style=\"font-size:14px;font-weight:600;\">${qty(r.stock, r.unit)}</div>` +\n              `${r.suggested ? `<div style=\"font-size:11px;color:var(--n-500);\">+${qty(r.suggested, r.unit)}${r.cost ? ` · ${__state.frInt(r.suggested * r.cost)} ${__state.curUnit()}` : ''}</div>` : ''}</div>` +\n",
   "              `<div style=\"font-size:14px;font-weight:600;\">${r.stock} ${__state.escTxt(r.unit || '')}</div>` +\n              `${r.suggested ? `<div style=\"font-size:11px;color:var(--n-500);\">+${r.suggested} ${__state.escTxt(r.unit)}${r.cost ? ` · ${__state.frInt(r.suggested * r.cost)} ${__state.curUnit()}` : ''}</div>` : ''}</div>` +\n"],
  ["        const all = configured.map((it) => {\n",
   "        const rows = configured.map((it) => {\n"],
  ["          .sort((a, b) => (a.stock / a.threshold) - (b.stock / b.threshold));\n        return { rows: all.slice(0, 5), total: all.length, tracked: items.length, configured: configured.length, source: 'restaurant' };\n",
   "          .sort((a, b) => (a.stock / a.threshold) - (b.stock / b.threshold))\n          .slice(0, 5);\n        return { rows, tracked: items.length, configured: configured.length, source: 'restaurant' };\n"],
  ["        /* Le seuil est celui de l'article (son « Alerte stock bas »), 5 à défaut : la règle de l'Inventaire et de la page Stock. */\n        const all = prods.map((p) => { const stock = cat.productStock(p.id); return { id: p.id, name: p.name, stock, threshold: cat.lowAt?.(p) || __state.LOW_STOCK_SEUIL, cover: daysOfCover(stock, sold.get(String(p.id)) || 0, 14) }; })\n          .filter((r) => r.stock <= r.threshold).sort((a, b) => a.stock - b.stock);\n        return { rows: all.slice(0, 5), total: all.length, tracked: prods.length, configured: prods.length, source: 'boutique' };\n",
   "        const rows = prods.map((p) => { const stock = cat.productStock(p.id); return { id: p.id, name: p.name, stock, threshold: __state.LOW_STOCK_SEUIL, cover: daysOfCover(stock, sold.get(String(p.id)) || 0, 14) }; })\n          .filter((r) => r.stock <= __state.LOW_STOCK_SEUIL).sort((a, b) => a.stock - b.stock).slice(0, 5);\n        return { rows, tracked: prods.length, configured: prods.length, source: 'boutique' };\n"],
];
function normalize(text) {
  /* Le fichier d'avant la découpe n'avait pas __state (core-split-test.mjs) : les deux écritures se lisent, et
     le fichier entier rend celle d'avant. */
  const whole = text.includes('window.KiwiDateRange = {'), plain = (code) => code.replaceAll('__state.', '');
  const either = (code, gone) => new RegExp((whole && gone && code.endsWith('\n\n') ? '\\n?' : '') + code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('__state\\.', '(?:__state\\.)?').replace(/\n\n$/, '\n\n?'));
  for (const [now, then] of SINCE) text = text.replace(either(now, !then), () => (whole ? plain(then) : then));
  return text.replace(/try \{ return c \? c\.derive\(data, ctx\) : \(data\[k\] \|\| null\); \}\n      catch \(_\) \{ return \{text: '·', unit: '', delta: null\}; \}/g, 'return c ? c.derive(data, ctx) : (data[k] || null);')
    .replaceAll(".catch(() => { e.data = null; e.error = 'unavailable'; e.changed = true; })", ".catch(() => { if (!e.data) { e.error = 'unavailable'; e.changed = true; } })")
    /* 23 déc. 2026 · un seul compte à la fois sur un chiffre (dark-startup-browser-test.mjs). */
    .replace(/ *\/\* Un seul compte à la fois[\s\S]*?const run = el\.__kiwiNumRun = \(el\.__kiwiNumRun \|\| 0\) \+ 1;\n/, '')
    .replace('      if (el.__kiwiNumRun !== run || el.isConnected === false) return;\n', '')
    .replace(/( *)((?:__state\.)?)animateNumber\(vEl, (?:__state\.)?parseAmountFromEl\(vEl\), val, \{ duration: animate \? 720 : 0, format: fmtV \}\);\n/,
      "$1if (animate) $2animateNumber(vEl, $2parseAmountFromEl(vEl), val, { duration: 720, format: fmtV });\n$1else vEl['inner' + 'HTML'] = fmtV(val);\n");
}
module.exports = { source, live, metadata, normalize };
