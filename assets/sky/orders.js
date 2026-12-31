/* Kiwi · Commandes, under the living sky (owner, 29 Dec 2026), drawn from nothing.
 *
 * The day is a ribbon: one stroke per order, at its hour, as tall as it is worth. Run
 * along it and the real ticket prints beside it. Below, one line per hour (or per day),
 * closed until it is pressed: then its orders unfold from it. However many there are,
 * only the lines on screen exist.
 *
 * Where the figures come from: a real shop's sales, refunds, cancellations and sums are
 * those of assets/pages-pro-spa-starter.js (it answers here through « kiwi-orders-ask »),
 * its ticket and its cancellation those of assets/sale-sheet.js. The sample shop's are
 * its own tickets (demoClock.js). Nothing is worked out twice. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)');
  const I = { cash: 'M560-440q-50 0-85-35t-35-85q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35ZM280-320q-33 0-56.5-23.5T200-400v-320q0-33 23.5-56.5T280-800h560q33 0 56.5 23.5T920-720v320q0 33-23.5 56.5T840-320H280Zm80-80h400q0-33 23.5-56.5T840-480v-160q-33 0-56.5-23.5T760-720H360q0 33-23.5 56.5T280-640v160q33 0 56.5 23.5T360-400Zm440 240H120q-33 0-56.5-23.5T40-240v-440h80v440h680v80ZM280-400v-320 320Z', card: 'M880-720v480q0 33-23.5 56.5T800-160H160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720Zm-720 80h640v-80H160v80Zm0 160v240h640v-240H160Zm0 240v-480 480Z', qr: 'M520-120v-80h80v80h-80Zm-80-80v-200h80v200h-80Zm320-120v-160h80v160h-80Zm-80-160v-80h80v80h-80Zm-480 80v-80h80v80h-80Zm-80-80v-80h80v80h-80Zm360-280v-80h80v80h-80ZM180-660h120v-120H180v120Zm-60 60v-240h240v240H120Zm60 420h120v-120H180v120Zm-60 60v-240h240v240H120Zm540-540h120v-120H660v120Zm-60 60v-240h240v240H600Zm80 480v-120h-80v-80h160v120h80v80H680ZM520-400v-80h160v80H520Zm-160 0v-80h-80v-80h240v80h-80v80h-80Zm40-200v-160h80v80h80v80H400Zm-190-90v-60h60v60h-60Zm0 480v-60h60v60h-60Zm480-480v-60h60v60h-60Z', bank: 'M200-280v-280h80v280h-80Zm240 0v-280h80v280h-80ZM80-120v-80h800v80H80Zm600-160v-280h80v280h-80ZM80-640v-80l400-200 400 200v80H80Zm178-80h444-444Zm0 0h444L480-830 258-720Z', cheque: 'M320-240h320v-80H320v80Zm0-160h320v-80H320v80ZM240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z', moto: 'M155-195q-35-35-35-85H40v-440q0-33 23.5-56.5T120-800h560v160h120l120 160v200h-80q0 50-35 85t-85 35q-50 0-85-35t-35-85H360q0 50-35 85t-85 35q-50 0-85-35Zm113.5-56.5Q280-263 280-280t-11.5-28.5Q257-320 240-320t-28.5 11.5Q200-297 200-280t11.5 28.5Q223-240 240-240t28.5-11.5ZM120-360h32q17-18 39-29t49-11q27 0 49 11t39 29h272v-360H120v360Zm628.5 108.5Q760-263 760-280t-11.5-28.5Q737-320 720-320t-28.5 11.5Q680-297 680-280t11.5 28.5Q703-240 720-240t28.5-11.5ZM680-440h170l-90-120h-80v120ZM360-540Z', bag: 'M240-80q-33 0-56.5-23.5T160-160v-480q0-33 23.5-56.5T240-720h80q0-66 47-113t113-47q66 0 113 47t47 113h80q33 0 56.5 23.5T800-640v480q0 33-23.5 56.5T720-80H240Zm0-80h480v-480h-80v80q0 17-11.5 28.5T600-520q-17 0-28.5-11.5T560-560v-80H400v80q0 17-11.5 28.5T360-520q-17 0-28.5-11.5T320-560v-80h-80v480Zm160-560h160q0-33-23.5-56.5T480-800q-33 0-56.5 23.5T400-720ZM240-160v-480 480Z', table: 'M173-600h614l-34-120H208l-35 120Zm307-60Zm192 140H289l-11 80h404l-10-80ZM160-160l49-360h-89q-20 0-31.5-16T82-571l57-200q4-13 14-21t24-8h606q14 0 24 8t14 21l57 200q5 19-6.5 35T840-520h-88l48 360h-80l-27-200H267l-27 200h-80Z', undo: 'M280-200v-80h284q63 0 109.5-40T720-420q0-60-46.5-100T564-560H312l104 104-56 56-200-200 200-200 56 56-104 104h252q97 0 166.5 63T800-420q0 94-69.5 157T564-200H280Z', off: 'M324-111.5Q251-143 197-197t-85.5-127Q80-397 80-480t31.5-156Q143-709 197-763t127-85.5Q397-880 480-880t156 31.5Q709-817 763-763t85.5 127Q880-563 880-480t-31.5 156Q817-251 763-197t-127 85.5Q563-80 480-80t-156-31.5ZM480-160q54 0 104-17.5t92-50.5L228-676q-33 42-50.5 92T160-480q0 134 93 227t227 93Zm252-124q33-42 50.5-92T800-480q0-134-93-227t-227-93q-54 0-104 17.5T284-732l448 448ZM480-480Z', done: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z', find: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z', x: 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z', print: 'M640-640v-120H320v120h-80v-200h480v200h-80Zm-480 80h640-640Zm560 100q17 0 28.5-11.5T760-500q0-17-11.5-28.5T720-540q-17 0-28.5 11.5T680-500q0 17 11.5 28.5T720-460Zm-80 260v-160H320v160h320Zm80 80H240v-160H80v-240q0-51 35-85.5t85-34.5h560q51 0 85.5 34.5T880-520v240H720v160Zm80-240v-160q0-17-11.5-28.5T760-560H200q-17 0-28.5 11.5T160-520v160h80v-80h480v80h80Z', pdf: 'M360-460h40v-80h40q17 0 28.5-11.5T480-580v-40q0-17-11.5-28.5T440-660h-80v200Zm40-120v-40h40v40h-40Zm120 120h80q17 0 28.5-11.5T640-500v-120q0-17-11.5-28.5T600-660h-80v200Zm40-40v-120h40v120h-40Zm120 40h40v-80h40v-40h-40v-40h40v-40h-80v200ZM320-240q-33 0-56.5-23.5T240-320v-480q0-33 23.5-56.5T320-880h480q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H320Zm0-80h480v-480H320v480ZM160-80q-33 0-56.5-23.5T80-160v-560h80v560h560v80H160Zm160-720v480-480Z', send: 'M120-160v-640l760 320-760 320Zm80-120 474-200-474-200v140l240 60-240 60v140Zm0 0v-400 400Z', down: 'M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z', past: 'M480-120q-138 0-240.5-91.5T122-440h82q14 104 92.5 172T480-200q117 0 198.5-81.5T760-480q0-117-81.5-198.5T480-760q-69 0-129 32t-101 88h110v80H120v-240h80v94q51-64 124.5-99T480-840q75 0 140.5 28.5t114 77q48.5 48.5 77 114T840-480q0 75-28.5 140.5t-77 114q-48.5 48.5-114 77T480-120Zm112-192L440-464v-216h80v184l128 128-56 56Z' };
  const W = {
    fr: { t: 'Commandes', ts: 'Ventes', find: 'Table, plat, client, montant…', findS: 'Produit, client, montant…', xls: 'Excel', past: 'Ventes antérieures', aujourdhui: 'Aujourd’hui', hier: 'Hier', septJours: '7 jours', trenteJours: '30 jours', cal: 'Dates', all: 'Tout', refund: 'Remboursements', cancel: 'Annulations', handover: 'Remises au client', in: 'Encaissé', net: 'Net encaissé', back: 'Remboursé', due: 'À recevoir', n: 'Commandes', ns: 'Ventes', avg: 'Panier moyen', cut: 'Annulations', one: '1 commande', many: '{n} commandes', cut1: '1 annulation', cutn: '{n} annulations', moves: '{n} au journal', oneS: '1 vente', manyS: '{n} ventes', table: 'Table {n}', refunded: 'Remboursé', refundOf: 'Remboursement', free: 'Rien à cette période', freeS: 'Les commandes apparaissent ici à la seconde où elles sont encaissées.', freeSs: 'Les ventes apparaissent ici à la seconde où elles sont encaissées.', none: 'Rien ne correspond', noneS: 'Essayez un autre mot ou retirez le filtre.', clear: 'Tout afficher', load: 'Chargement du journal…', fail: 'Journal indisponible. Des remboursements ou annulations peuvent manquer.', long: 'Les annulations se lisent sur 32 jours au plus.', again: 'Réessayer', pick: 'Choisissez une commande', print: 'Imprimer', pdf: 'Facture', send: 'Envoyer', close: 'Fermer', ref: 'Ticket', time: 'Heure', why: 'Motif', orig: 'Vente d’origine', repay: 'Rembourser', repayS: 'Aucun montant n’a été encaissé pour cet exemple. Pour rembourser un vrai paiement, ouvrez la caisse, puis Remboursements.', sending: 'Envoi à l’imprimante…', sent: 'Envoyé à l’imprimante.', noPrinter: 'Aucune imprimante connectée.', ribbon: 'Commandes heure par heure', list: 'Liste des commandes', sync: 'Facture disponible dès que la vente est synchronisée', who: 'Par', demo: 'Exemple', desk: 'Depuis le tableau de bord' },
    en: { t: 'Orders', ts: 'Sales', find: 'Table, dish, customer, amount…', findS: 'Product, customer, amount…', xls: 'Excel', past: 'Past sales', aujourdhui: 'Today', hier: 'Yesterday', septJours: '7 days', trenteJours: '30 days', cal: 'Dates', all: 'All', refund: 'Refunds', cancel: 'Cancellations', handover: 'Handovers', in: 'Collected', net: 'Net collected', back: 'Refunded', due: 'To collect', n: 'Orders', ns: 'Sales', avg: 'Average basket', cut: 'Cancellations', one: '1 order', many: '{n} orders', cut1: '1 cancellation', cutn: '{n} cancellations', moves: '{n} in the journal', oneS: '1 sale', manyS: '{n} sales', table: 'Table {n}', refunded: 'Refunded', refundOf: 'Refund', free: 'Nothing in this period', freeS: 'Orders appear here the second they are paid.', freeSs: 'Sales appear here the second they are paid.', none: 'Nothing matches', noneS: 'Try another word or remove the filter.', clear: 'Show all', load: 'Loading activity…', fail: 'Activity unavailable. Some refunds or cancellations may be missing.', long: 'Cancellations can be read over 32 days at most.', again: 'Try again', pick: 'Pick an order', print: 'Print', pdf: 'Invoice', send: 'Send', close: 'Close', ref: 'Receipt', time: 'Time', why: 'Reason', orig: 'Original sale', repay: 'Refund', repayS: 'No money was taken for this example. To refund a real payment, open the till, then Refunds.', sending: 'Sending to the printer…', sent: 'Sent to the printer.', noPrinter: 'No printer connected.', ribbon: 'Orders hour by hour', list: 'List of orders', sync: 'Invoice available once the sale is synced', who: 'By', demo: 'Example', desk: 'From the dashboard' },
    ar: { t: 'الطلبات', ts: 'المبيعات', find: 'طاولة، طبق، زبون، مبلغ…', findS: 'منتج، زبون، مبلغ…', xls: 'Excel', past: 'المبيعات السابقة', aujourdhui: 'اليوم', hier: 'أمس', septJours: '7 أيام', trenteJours: '30 يومًا', cal: 'التواريخ', all: 'الكل', refund: 'المبالغ المستردة', cancel: 'الإلغاءات', handover: 'التسليمات', in: 'المقبوض', net: 'صافي المقبوض', back: 'المسترد', due: 'للتحصيل', n: 'الطلبات', ns: 'المبيعات', avg: 'متوسط السلة', cut: 'الإلغاءات', one: 'طلب واحد', many: '{n} طلبات', cut1: 'إلغاء واحد', cutn: '{n} إلغاءات', moves: '{n} في السجل', oneS: 'بيعة واحدة', manyS: '{n} مبيعات', table: 'طاولة {n}', refunded: 'مسترد', refundOf: 'استرداد', free: 'لا شيء في هذه الفترة', freeS: 'تظهر الطلبات هنا لحظة تحصيلها.', freeSs: 'تظهر المبيعات هنا لحظة تحصيلها.', none: 'لا شيء يطابق', noneS: 'جرّب كلمة أخرى أو أزل الفلتر.', clear: 'عرض الكل', load: 'جارٍ تحميل السجل…', fail: 'السجل غير متاح. قد تنقص بعض المبالغ المستردة أو الإلغاءات.', long: 'تُقرأ الإلغاءات على 32 يومًا كحد أقصى.', again: 'إعادة المحاولة', pick: 'اختر طلبًا', print: 'طباعة', pdf: 'فاتورة', send: 'إرسال', close: 'إغلاق', ref: 'التذكرة', time: 'الوقت', why: 'السبب', orig: 'البيعة الأصلية', repay: 'استرداد', repayS: 'لم يُحصَّل أي مبلغ لهذا المثال. لاسترداد دفعة حقيقية افتح الصندوق ثم الاستردادات.', sending: 'جارٍ الإرسال إلى الطابعة…', sent: 'أُرسل إلى الطابعة.', noPrinter: 'لا توجد طابعة متصلة.', ribbon: 'الطلبات ساعة بساعة', list: 'قائمة الطلبات', sync: 'الفاتورة متاحة بعد مزامنة البيعة', who: 'بواسطة', demo: 'مثال', desk: 'من لوحة التحكم' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), cm = () => (root.lang === 'ar' ? '، ' : ', '), w = (k, o) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]), loc = () => ({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' })[lang()];
  const esc = (s) => String(s == null ? '' : window.KiwiSkyWords ? window.KiwiSkyWords(String(s)) : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), fig = (x) => `<bdi dir="${/[\u0600-\u06ff]/.test(x) ? 'auto' : 'ltr'}">${esc(x)}</bdi>`;
  const icon = (k, c = '') => `<svg class="${c}" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`;
  const K = () => window.KiwiDateRange, Dr = () => window.KiwiDayReport, H = () => window.KiwiSkyHome, num = (v, d) => H().num(v, d), unit = () => H().unit(), g = () => window.gsap;
  const type = () => { try { return window.KiwiVenue.getVenueType() || 'restaurant'; } catch (_) { return 'restaurant'; } }, food = () => type() === 'restaurant';
  const sheet = () => (window.Kiwi && window.Kiwi.saleSheet) || null;

  let host, sc, el = {}, on = false, M = null, L = [], V = [], F = { kind: 'all', pay: '', q: '' }, sel = null, sig = '', fresh = true, zone;

  let visit = 0, pending = 0, queued = null, typing = 0, scroll = 0, resize, view, model, indexing = 0;
  const asking = () => el.paper.classList.contains('asks');
  function cancelChoice() { clearTimeout(pending); pending = 0; }

  /* ── 1 · the orders of the period ── */
  function span() { const [a, z] = K().bounds(K().getDateRange()), R = Dr(); return [a, z === Infinity ? R.dayBounds(R.today()).to : z]; }
  const DEMO = { cash: { fr: 'Espèces', en: 'Cash', ar: 'نقدًا' }, card: { fr: 'Carte', en: 'Card', ar: 'بطاقة' }, wallet: { fr: 'Virement', en: 'Bank transfer', ar: 'تحويل بنكي' }, cheque: { fr: 'Chèque', en: 'Cheque', ar: 'شيك' } };
  /* the sample shop: its own tickets, with the sums any list of them has */
  function example(a, z) {
    const rows = window.KiwiHomeChannels.rows(a, z), hit = (s, p) => !p.length || p.includes(s.method) || p.includes('ch-' + s.channel), names = {}; window.KiwiHomeChannels.read().list.forEach((c) => { names[c.id] = c.label; });
    const labels = {}, ways = new Set(), chans = new Set(); Object.keys(DEMO).forEach((k) => { labels[k] = DEMO[k][lang()]; }); rows.forEach((s) => { ways.add(s.method); chans.add(s.channel); });
    return { rows, events: [], refundedOf: new Map(), labels, hit, amountOf: (s) => s.amount, keysOf: (s) => [s.method], example: true, channels: names, zone: Dr().timezone && Dr().timezone(), whole: true,
      methods: [...['cash', 'card', 'wallet', 'cheque'].filter((k) => ways.has(k)).map((id) => ({ id, label: labels[id] })), ...(chans.size > 1 ? Object.keys(names).filter((k) => chans.has(k) && k !== 'cheque').map((k) => ({ id: 'ch-' + k, label: names[k] })) : [])],
      sums: (list) => { const t = list.reduce((n, s) => n + Math.round(s.amount * 100), 0) / 100; return { collected: t, returned: 0, total: t, count: list.length, receivable: 0 }; } };
  }
  function load() {
    if (!on) return; const [a, z] = span(); if (window.KiwiHomeChannels.demo()) { take(example(a, z), a, z); return; }
    const go = window.Kiwi && window.Kiwi.handlers && window.Kiwi.handlers['nav-transactions']; if (go) (go.shipped || go)();
  }
  document.addEventListener('kiwi-orders-ask', (e) => { if (!on || window.KiwiHomeChannels.demo()) return; const [a, z] = span(); e.detail.from = a; e.detail.to = z; const mine = visit; e.detail.take = (m) => { if (on && visit === mine) take(m, a, z); }; });
  const kindOf = (o) => (o.ev ? (o.s.kind === 'takeout-handover' ? 'handover' : 'cancel') : o.back ? 'refund' : 'sale');
  function take(m, a, z) {
    if (asking()) { queued = [m, a, z]; return; }
    const r = m.rows, key = [lang(), type(), a, z, m.zone].join('|');
    const s = JSON.stringify([key, r.length, m.events, [...m.refundedOf], m.methods, m.loading, m.failed, m.whole, m.example, m.past, r.length ? '' : window.KiwiSkyBooks.way('sales')]);
    /* The bridge makes a new array, even for an unchanged book. Totals alone miss tender corrections. */
    if (sig === s && r.every((x, i) => x === M.rows[i] || JSON.stringify(x) === JSON.stringify(M.rows[i]))) return;
    cancelAnimationFrame(indexing); indexing = 0;
    const had = model && model.key === key, top = V[0]; sig = s; M = m; M.from = a; M.to = z; zone = m.zone;
    M.days = []; for (let d = Dr().businessDay(a), n = 0, f; n < 800 && (f = Dr().dayBounds(d).from) < z; d = Dr().shiftDay(d, 1), n++) M.days.push({ d, f });
    L = r.map((x) => ({ s: x, ts: +x.ts, v: +x.amount, back: x.kind === 'refund' || +x.amount < 0, id: String(x.cursor || x.saleId || x.id || x.ts) })).concat(m.events.map((x) => ({ s: x, ev: true, ts: +x.ts, v: 0, id: 'ev' + (x.eventId || x.ts) }))); L.sort((p, q) => q.ts - p.ts);
    model = { key, days: z - a > 9e7, ids: new Map(), sales: new Map(), kinds: {}, views: new Map(), words: new Map(), indexed: 0, cuts: 0 };
    for (const o of L) {
      const k = kindOf(o); model.kinds[k] = (model.kinds[k] || 0) + 1;
      o.group = model.days ? dayOf(o.ts) : Math.floor((o.ts - a) / 36e5); model.ids.set(o.id, o);
      if (!o.ev) { const id = o.s.saleId ?? o.s.id; if (id != null) model.sales.set(String(id), o); }
      else if (k === 'cancel' && o.s.kind !== 'restore') model.cuts++;
    }
    model.methods = M.methods.filter(m => L.some(o => !o.ev && M.hit(o.s, [m.id])));
    if (F.pay && !m.methods.some((x) => x.id === F.pay)) F.pay = ''; if (F.kind !== 'all' && !model.kinds[F.kind]) F.kind = 'all';
    if (sel) sel = model.ids.get(sel.id) || model.sales.get(String(sel.s.saleId ?? sel.s.id)) || null;
    $('[data-action=past-sales-open]', host).hidden = !m.past;
    chips(); sift({ grow: had && top && L.length && top.id !== L[0].id, fresh }); note(); fresh = false;
  }

  /* ── 2 · what an order says. Worked out when it is about to be seen, once ── */
  const clocks = {}; const fmt = (o) => { const k = lang() + zone + JSON.stringify(o), Z = globalThis.KiwiZoneLaw, D = (Z && Z.DateTimeFormat) || Intl.DateTimeFormat; let tz = zone; try { tz = (Z && Z.effectiveZone && Z.effectiveZone(zone, Date.now())) || zone; } catch (_) {} return clocks[k] || (clocks[k] = new D(loc(), { ...o, timeZone: tz || undefined })); };
  const clock = (ts) => fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ts), dayOf = (ts) => { const A = M.days; if (!A) return Dr().businessDay(ts); let a = 0, b = A.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (A[m].f <= ts) a = m; else b = m - 1; } return A[a].d; }, dayText = (d) => { const x = window.KiwiSkyHome.first(fmt({ weekday: innerWidth < 480 ? 'short' : 'long', day: 'numeric', month: 'long' }).format(Dr().dayBounds(d).from + 432e5)); return x[0].toUpperCase() + x.slice(1); };
  const WAY = { takeaway: 'bag', delivery: 'moto', glovo: 'moto', orderpro: 'qr' };
  const PAY = (k) => (/cash/.test(k) ? 'cash' : /qr|tap/.test(k) ? 'qr' : /transfer|wallet/.test(k) ? 'bank' : /cheque/.test(k) ? 'cheque' : 'card');
  const flat = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe');
  /* a menu can hold a hundred thousand dishes: their photos are gathered between two pictures */
  let photos = null, gathering = 0, photoRevision = 0;
  function gather() { photos = new Map(); const mine = photos; let A = []; try { A = window.KiwiMenuStore.items() || []; } catch (_) {} let i = 0; const go = () => { if (mine !== photos) return; const t = performance.now(); while (i < A.length && performance.now() - t < 4) for (let n = 0; n < 200 && i < A.length; n++, i++) { const x = A[i], u = x.photo || x.image || x.img; if (u && typeof u === 'string') mine.set(flat(x.name), u); } if (i < A.length) gathering = setTimeout(go, 12); else { gathering = 0; photoRevision++; if (mine.size && on && L.length) redraw(); } }; gathering = setTimeout(go, 0); }
  function photo(l) {
    if (l.photo) return 'assets/' + l.photo + '.webp'; if (!photos) gather(); return photos.get(flat(l.name)) || '';
  }
  function look(o) {
    if (o.k === lang() && o.rev === photoRevision) return o; o.k = lang(); o.rev = photoRevision; const s = o.s; o.t = clock(o.ts);
    if (o.ev) { const x = M.textOf(s); o.title = x.label; o.sub = [x.refs, x.who].filter(Boolean).join(cm()); o.pay = x.cashNote; o.icon = o.s.kind === 'takeout-handover' ? 'done' : 'off'; o.x = x; o.amount = x.orderValue ? num(x.orderValue / 100) : ''; o.lines = s.lines || []; return o; }
    const lines = o.lines = (Array.isArray(s.lines) ? s.lines : []).filter((l) => l && l.name), what = lines.map((l) => (l.qty > 1 ? l.qty + '\u00a0' : '') + l.name).join(cm()) || (M.soldWhat && M.soldWhat(String(s.label || ''))) || s.label || '', ch = String(s.channel || ''), way = (M.channels || {})[ch] || (M.methods.find((x) => x.id === 'ch-' + ch) || {}).label || '';
    const tb = food() ? s.table || s.tableNo || (/^(?:table|T)\s?(\w{1,4})$/i.exec(String(s.label || '')) || [])[1] : '', who = M.example ? (s.known ? s.customer : '') : M.clientOf(s);
    const keys = M.keysOf(s), paid = keys.map((k) => M.labels[k] || k).join(' + '); o.done = !o.back && M.refundedOf.get(String(s.saleId || s.id)) > 0;
    o.title = o.back ? w('refundOf') : tb ? w('table', { n: tb }) : food() && way ? way : what || w(food() ? 'ref' : 'ref') + ' ' + (s.ref || ''); o.sub = o.back ? why(s.reason) || s.originalRef || what : tb || food() && way ? what : [who, way].filter(Boolean).join(cm()); if (o.sub === o.title) o.sub = ''; if (who && (tb || food())) o.sub = [who, o.sub].filter(Boolean).join(cm());
    o.pay = o.done ? w('refunded') : o.back ? (s.actor || paid) : paid; o.how = PAY(keys[0]); o.icon = o.back ? 'undo' : WAY[ch] && !tb ? WAY[ch] : o.how; o.way = way; o.who = who;
    o.pic = o.back ? '' : lines.map(photo).find(Boolean) || ''; const cents = Math.abs(o.v) % 1 ? 2 : 0; o.amount = (o.v < 0 ? '−' : '') + num(Math.abs(o.v), cents); return o;
  }
  const hay = (o) => { if (o.hk !== lang()) { o.hk = lang(); look(o); o.hs = ' ' + flat([o.title, o.sub, o.pay, o.amount, o.amount.replace(/[^\d,.]/g, ''), o.t, o.s.ref, o.s.label, o.s.staff, o.s.seller, o.s.server, o.who, ...o.lines.map((l) => l.name)].join(' ')) + ' '; } return o.hs; };

  /* ── 3 · filters, figures ── */
  /* Index once, in short slices. Only the shortest posting list needs the full phrase check. */
  function candidates(said, q) {
    if (!q.length) return L;
    const end = performance.now() + 4;
    while (model.indexed < L.length) {
      const x = L[model.indexed++], seen = new Set();
      for (const word of hay(x).split(' ')) for (let i = 1; i <= 2 && i <= word.length; i++) {
        const k = word.slice(0, i); if (seen.has(k)) continue; seen.add(k);
        let list = model.words.get(k); if (!list) model.words.set(k, list = []); list.push(x);
      }
      if (L.length > 1000 && !(model.indexed % 64) && performance.now() >= end) return null;
    }
    let source = L; for (const t of q) { const hits = model.words.get(t.slice(0, 2)) || []; if (hits.length < source.length) source = hits; }
    return source;
  }
  function filter(source, said, q) {
    const methods = F.pay ? [F.pay] : [], exact = [], matches = [];
    for (const x of source) {
      if (F.kind !== 'all' && kindOf(x) !== F.kind || F.pay && (x.ev || !M.hit(x.s, methods))) continue;
      if (!q.length) matches.push(x);
      else if (x.hs.includes(' ' + said + ' ') || x.hs.includes(' ' + said + ',')) exact.push(x);
      else if (!exact.length && q.every(t => x.hs.includes(' ' + t))) matches.push(x);
    }
    const rows = exact.length ? exact : matches, groups = [], where = new Map(), money = [], points = []; let head;
    for (const x of rows) {
      if (!head || x.group !== head.h) groups.push(head = { h: x.group, n: 0, cents: 0, c: 0, days: model.days, L: [] });
      where.set(x, { g: head, i: head.L.length }); head.L.push(x);
      if (x.ev) { if (kindOf(x) === 'cancel' && x.s.kind !== 'restore') head.c++; continue; }
      const cents = Math.round(M.amountOf(x.s, methods) * 100); money.push(x.s); head.n += x.back ? 0 : 1; head.cents += cents;
      if (!model.days && cents) points.push({ o: x, v: cents / 100 });
    }
    for (const g of groups) g.v = g.cents / 100;
    return { rows, groups, where, points: points.reverse(), sums: M.sums(money, methods) };
  }
  function sift(o = {}) {
    cancelAnimationFrame(indexing); indexing = 0;
    const said = flat(F.q).trim(), q = said.split(/\s+/).filter(Boolean), key = [F.kind, F.pay, said].join('|');
    let next = model.views.get(key);
    if (!next) {
      const source = candidates(said, q);
      if (!source) { indexing = requestAnimationFrame(() => sift(o)); return; }
      next = filter(source, said, q); model.views.set(key, next);
      if (model.views.size > 6) model.views.delete(model.views.keys().next().value);
    }
    if (next === view) return;
    if (run) run.progress(1); view = next; V = view.rows;
    if (sel && !view.where.has(sel)) sel = null; if (!sel && V.length && wide()) sel = V[0];
    figures(q); lay(o); ribbon.aim(o); mark(); if (wide() || modal) ticket(sel, { quiet: !o.pick });
  }
  /* nothing yet, and its orders are on their way: neither « nothing » nor nought */
  const coming0 = () => !L.length && !M.failed && (window.KiwiSkyBooks.way('sales') || M.loading && 'load');
  function figures(q) {
    const t = view.sums, cut = model.cuts, A = [], bare = coming0();
    A.push([w(t.returned ? 'net' : 'in'), num(t.total), unit()], [w(food() ? 'n' : 'ns'), num(t.count)]); /* no order, no average */ /* net of refunds, as the home says it (docs/decisions/2026-10-24-wave-d.md, DM-1) */ if (t.count) A.push([w('avg'), num(t.total / t.count, 0), unit()]); if (t.returned) A.push([w('back'), num(t.returned), unit(), 'dn']); if (t.receivable) A.push([w('due'), num(t.receivable), unit()]); if (cut) A.push([w('cut'), num(cut)]); if (bare) A.forEach((x) => { x[1] = x[2] = ''; });
    const W0 = el.figs.clientWidth || 600; el.figs.style.setProperty('--fs', Math.max(30, Math.min(54, (W0 - A.length * 52 - (A.length - 1) * 44) / (A.reduce((k, x) => k + x[1].length, 0) * .53))).toFixed(1) + 'px');
    const n = el.figs.children.length; if (n !== A.length || el.figs.dataset.l !== lang()) { el.figs.dataset.l = lang(); el.figs.innerHTML = A.map((x) => `<div class="${x[3] || ''}"><span></span><p><b></b><i></i></p></div>`).join(''); }
    const D = [...el.figs.children], x0 = on && !fresh && !calm.matches && !q.length && D.map((d) => d.offsetLeft); D.forEach((d, i) => { d.className = A[i][3] || ''; $('span', d).textContent = A[i][0]; H().roll($('b', d), A[i][1], { plain: q.length > 0 }); $('i', d).textContent = A[i][2] || ''; });
    /* a longer total pushes the figures beside it: they slide there */
    if (x0) D.map((d) => d.offsetLeft).forEach((x, i) => { if (Math.abs(x - x0[i]) > 1) for (const c of D[i].children) /* what is inside: the figure itself belongs to the arrival (gsap), which would keep a slide's place for good */ c.animate([{ translate: x0[i] - x + 'px 0' }, { translate: '0 0' }], { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)' }); });
  }
  function chips() {
    const n = model.kinds, many = model.methods, list = [['', w('all')], ...(many.length > 1 || F.pay ? many.map((m) => [m.id, m.label]) : [])], kinds = ['refund', 'cancel', 'handover'].filter((k) => n[k]);
    const s = lang() + JSON.stringify(list) + kinds.map((k) => k + n[k]); if (el.chips._s !== s) { el.chips._s = s; el.chips.innerHTML = list.map(([id, t]) => `<button type="button" data-pay="${esc(id)}">${esc(t)}</button>`).join('') + (kinds.length ? '<i></i>' : '') + kinds.map((k) => `<button type="button" data-kind="${k}">${esc(w(k))}<b>${n[k]}</b></button>`).join(''); }
    el.chips.style.display = list.length + kinds.length > 1 ? '' : 'none'; /* « all » alone is not a choice */ $$('button', el.chips).forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind ? F.kind === b.dataset.kind : F.kind === 'all' && F.pay === b.dataset.pay)); const r = K().getDateRange(); $$('[data-r]', el.per).forEach((b) => { const y = b.dataset.r === r || b.dataset.r === 'personnalise' && !$(`[data-r="${r}"]`, el.per); b.classList.toggle('on', y); b.setAttribute('aria-pressed', y); }); $('[data-r=personnalise]', el.per).textContent = r === 'personnalise' ? (($('[data-dr-label]') || {}).textContent || w('cal')).replace(new RegExp('\\s' + new Date().getFullYear() + '$'), '') : w('cal'); host.dispatchEvent(new Event('kw:drawn', { bubbles: true }));
  }
  function note() { const t = M.failed ? w('fail') : M.loading ? (L.length ? w('load') : '') : !M.whole ? w('long') : ''; el.note.hidden = !t; el.note.innerHTML = t ? `<span>${esc(t)}</span>${M.failed ? `<button type="button" data-again>${esc(w('again'))}</button>` : ''}` : ''; }

  /* ── 4 · the list: one line per hour or per day, closed until it is pressed, and only what is on screen exists ── */
  const RH = 76, HH = 72, GAP = 26, CHEV = 'M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z'; let T = [], pool = new Map(), who = new WeakMap(), opened = new Set(), reach = '', tall = 0, keep = false, cur = null, run = null, busy = false;
  const listed = () => !!F.q.trim() || F.kind !== 'all', topOf = () => el.list.getBoundingClientRect().top - sc.getBoundingClientRect().top, under = (x) => x.L.length * RH + GAP;
  function lay(o = {}) {
    const days = model.days, was = T[0] && T[0].h, now = days + '|' + M.from;
    /* what is on the fire belongs to today, and leaves the place to what is looked for */ el.now.classList.toggle('no', !food() || listed() || K().getDateRange() !== 'aujourdhui');
    if (reach !== now) { reach = now; opened.clear(); }
    T = view.groups; for (const x of T) x.open = listed() || opened.has(x.h);
    if (cur) cur = cur.L ? T.find((q) => q.h === cur.h) || null : sel; keep = false; place(); pool.forEach(off); pool.clear(); el.list.classList.toggle('dy', days); el.void.hidden = V.length > 0; const bare = !V.length && coming0(), way = bare && (bare === 'load' ? { t: w('load') } : window.KiwiSkyBooks.way.say('sales')); el.void.classList.toggle('way', !!bare && bare !== 'off'); if (way) el.void.innerHTML = `<b>${esc(way.t)}</b><span>${esc(way.s || '')}</span>`; else if (!V.length) el.void.innerHTML = `<b>${esc(w(L.length ? 'none' : 'free'))}</b><span>${esc(w(L.length ? 'noneS' : food() ? 'freeS' : 'freeSs'))}</span>${L.length ? `<button type="button" class="ns-l" data-clear><span>${esc(w('clear'))}</span></button>` : ''}`; see();
    if (o.grow && !calm.matches && g() && T[0]) { const p = pool.get(T[0]); if (T[0].h !== was) g().from(el.list, { y: -HH, duration: .8, ease: 'elastic.out(1,.85)', clearProps: 'transform' }); else if (p && T[0].open) { g().from(p.b, { y: -RH, duration: .8, ease: 'elastic.out(1,.85)', clearProps: 'transform' }); const f = p.r.get(0); if (f) g().from(f.firstElementChild, { opacity: 0, scale: .94, duration: .5, ease: 'expo.out', clearProps: 'all' }); } else if (p) g().from($$('.op-n,.op-v', p.n), { y: 12, opacity: 0, duration: .6, ease: 'expo.out', clearProps: 'all' }); }
  }
  /* an hour taken off the list takes its movement with it: one that goes on after it is gone is measured at the root of the page */ const off = (p) => { if (g()) g().killTweensOf([p.h, p.b]); p.n.remove(); };
  function place() { let y = 0; T.forEach((x) => { x.y = y; x.H = HH + (x.open ? under(x) : 0); y += x.H; const p = pool.get(x); if (p) { p.n.style.top = x.y + 'px'; p.n.style.height = x.H + 'px'; } }); tall = y; room(); }
  /* closing an hour near the end of the page never makes it jump: the room it took goes as one scrolls back up */
  function room() { const need = keep ? sc.clientHeight - topOf() - (parseFloat(getComputedStyle(sc).paddingBottom) || 0) : 0; if (need <= tall) keep = false; el.list.style.height = Math.max(tall, need) + 'px'; }
  const first = (y) => { let a = 0, b = T.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (T[m].y <= y) a = m; else b = m - 1; } return a; };
  function see() {
    if (!on || !T.length) return; const born = []; if (keep) room(); const top = topOf(), a = -top - 300, z = sc.clientHeight - top + 300; if (!busy) pool.forEach((p, x) => { if (x.y + x.H < a || x.y > z) { off(p); pool.delete(x); } });
    for (let i = first(Math.max(0, a)); i < T.length && T[i].y <= z; i++) {
      const x = T[i]; let p = pool.get(x); if (!p) { p = { n: document.createElement('div'), r: new Map() }; p.n.className = 'op-g'; p.n.setAttribute('role', 'none'); p.n.style.cssText = `top:${x.y}px;height:${x.H}px`; p.n.innerHTML = '<div class="op-hd" role="treeitem" aria-level="1"><div></div></div><div class="op-rs" role="group"></div>'; [p.h, p.b] = p.n.children; p.h.id = 'op-h' + x.h; who.set(p.h, x); title(p, x); pool.set(x, p); let k = i + 1; while (k < T.length && !pool.has(T[k])) { if (T[k].y > z) k = T.length; else k++; } el.list.insertBefore(p.n, k < T.length ? pool.get(T[k]).n : null); }
      p.n.classList.toggle('st', x.open && -top > x.y + 1); if (!x.open) continue; const f = Math.max(0, Math.floor((a - x.y - HH) / RH)), l = Math.min(x.L.length - 1, Math.floor((z - x.y - HH) / RH)); p.r.forEach((n, k) => { if (k < f || k > l) { n.remove(); p.r.delete(k); } });
      for (let k = f; k <= l; k++) if (!p.r.has(k)) { const n = document.createElement('div'), o = x.L[k]; n.className = 'op-row'; n.id = 'op-' + i + '-' + k; n.setAttribute('role', 'treeitem'); n.setAttribute('aria-level', '2'); n.style.top = k * RH + 'px'; who.set(n, o); line(n, o); p.r.set(k, n); p.b.append(n); born.push(n); }
    }
    if (born.length) trim(...born);
  }
  const trim = (...L) => { const W = window.KiwiSkyWords; if (W && W.fit) W.fit(...L); };
  /* a closed line says what the hour is worth, and shows what left the kitchen */
  function shots(x) { const S = []; for (let i = 0; i < x.L.length && i < 30 && S.length < 4; i++) { const o = look(x.L[i]); if (o.pic && !S.some((q) => q.pic === o.pic)) S.push(o); } return S; }
  function title(p, x) {
    const how = [x.n ? (x.n === 1 ? w(food() ? 'one' : 'oneS') : w(food() ? 'many' : 'manyS', { n: num(x.n) })) : '', x.c ? w(x.c === 1 ? 'cut1' : 'cutn', { n: num(x.c) }) : ''].filter(Boolean).join(cm()) || w('moves', { n: num(x.L.length) }); p.s = shots(x);
    p.h.setAttribute('aria-expanded', x.open); p.n.classList.toggle('on', x.open); p.h.classList.toggle('at', cur === x); p.h.firstElementChild.innerHTML = `<h3>${esc(x.days ? dayText(x.h) : `${(5 + x.h) % 24}${lang() === 'fr' ? ' h' : ':00'}`)}</h3><span class="op-n">${esc(how)}<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="${CHEV}"/></svg></span><i class="op-pk" aria-hidden="true">${p.s.map((o) => `<img src="${esc(o.pic)}" alt="" decoding="async">`).join('')}</i><b class="op-v">${fig(num(x.v))}<em>${esc(unit())}</em></b>`;
  }
  /* open or close: the orders come out of their line, and the hours below slide exactly as far as they make room */
  function fold(x, to, k = {}) {
    if (run) run.progress(1); if (x.open === to) return; const p = pool.get(x), h = sc.clientHeight, full = under(x), still = !p || !g() || calm.matches || k.still; let s = 0;
    if (!to) { s = Math.max(0, -topOf() - x.y); keep = true; if (s) sc.scrollTop -= s; } x.open = to; if (!listed()) opened[to ? 'add' : 'delete'](x.h); place(); const X = topOf() + x.y + HH; if (p) { p.h.setAttribute('aria-expanded', to); p.n.classList.toggle('on', to); }
    const end = () => { run = null; busy = false; pool.forEach((q) => { q.n.style.transform = q.n.style.clipPath = ''; q.n.classList.remove('fo', 'fc'); }); if (p) { p.b.style.transform = ''; if (!x.open) { p.r.forEach((n) => n.remove()); p.r.clear(); } } see(); };
    const s0 = sc.scrollTop, o = k.go, at = o ? X + view.where.get(o).i * RH : 0; let add = !to ? 0 : o ? (at < 90 || at > h - 130 ? Math.max(0, at - h * .4) : 0) : Math.max(0, X + Math.min(full, RH * 3.4) - h); add = Math.min(add, Math.max(0, sc.scrollHeight - h - s0));
    if (still) { end(); if (add) sc.scrollTop = s0 + add; return; } const D = Math.max(0, Math.min(to ? full : full - s, h + 40 + add - X)), box = to ? full : 0; busy = true; see();
    const next = [...pool].filter(([q]) => q.y > x.y).map(([, q]) => q.n), c = { v: to ? 0 : D, p: 0 }; p.n.classList.add(to ? 'fo' : 'fc'); let hand = false; const free = () => { hand = true; }; sc.addEventListener('wheel', free, { once: true, passive: true });
    const draw = () => { const y = c.v - box; p.n.style.clipPath = `inset(0 -24px ${-y}px -24px)`; next.forEach((n) => { n.style.transform = `translateY(${y}px)`; }); if (!to) p.b.style.transform = `translateY(${-s + (c.v - D) * .3}px)`; if (add && !hand) sc.scrollTop = s0 + add * c.p; }; draw();
    if (to) { const R = [...p.r].filter(([i]) => X + i * RH < h + add).map(([, n]) => n), pk = $$('.op-pk img', p.n), fly = new Map(p.s.map((q, i) => [p.r.get(view.where.get(q).i), pk[i]]).filter(([n, i]) => n && i && i.offsetWidth)); R.forEach((n, i) => { const im = fly.get(n), ic = $('.ns-ic', n), d = Math.min(.16, i * .018); if (im && ic) { const f = im.getBoundingClientRect(), t = ic.getBoundingClientRect(); g().fromTo(ic, { x: f.x + f.width / 2 - t.x - t.width / 2, y: f.y + f.height / 2 - t.y - t.height / 2, scale: f.width / t.width }, { x: 0, y: 0, scale: 1, duration: .56, delay: d * .5, ease: 'power3.out', clearProps: 'transform' }); } g().fromTo([...n.firstElementChild.children].filter((e) => e !== ic || !im), { y: -26, opacity: 0 }, { y: 0, opacity: 1, duration: .5, delay: (im ? .2 : .05) + d, ease: 'power3.out', clearProps: 'transform,opacity' }); }); }
    run = g().to(c, { v: to ? D : 0, p: 1, duration: to ? .6 : .46, ease: 'power3.out', onUpdate: draw, onComplete: () => { sc.removeEventListener('wheel', free); end(); } });
  }
  function line(n, x) { look(x); n.setAttribute('aria-selected', x === sel); n.classList.toggle('is', x === sel); n.innerHTML = `<div><i class="ns-ic">${x.pic ? `<img src="${esc(x.pic)}" alt="" loading="lazy" decoding="async">` : icon(x.icon)}</i><span class="ns-m"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span><span class="ns-e"><b class="${x.v < 0 || x.done ? 'dn' : x.ev ? 'mute' : ''}">${x.amount ? fig(x.amount) + `<em>${esc(unit())}</em>` : ''}</b><small><time>${fig(x.t)}</time>${esc(x.ev ? '' : x.pay)}</small></span></div>`; }
  const redraw = () => { pool.forEach((p, x) => { title(p, x); p.r.forEach((n, i) => line(n, x.L[i])); }); trim(el.list); };
  function mark() { pool.forEach((p, x) => { p.h.classList.toggle('at', cur === x); if (cur === x) el.list.setAttribute('aria-activedescendant', p.h.id); p.r.forEach((n, i) => { const o = x.L[i], y = o === sel; if (n.classList.contains('is') !== y) { n.classList.toggle('is', y); n.setAttribute('aria-selected', y); } if (o === cur) el.list.setAttribute('aria-activedescendant', n.id); }); }); }
  /* what one looks for is brought into view: its hour opens, in view if it is there, at once if it is far */
  function reveal(o, smooth) {
    const x = o && (o.L ? o : view.where.get(o)?.g); if (!x) return; if (o !== x && !x.open) { const y = topOf() + x.y; if (smooth && y > -HH && y < sc.clientHeight - HH) { fold(x, true, { go: o }); return; } fold(x, true, { still: true }); }
    const top = topOf() + sc.scrollTop + x.y + (o === x ? 0 : HH + view.where.get(o).i * RH), h = sc.clientHeight; if (top < sc.scrollTop + (o === x ? 20 : 90) || top > sc.scrollTop + h - 130) sc.scrollTo({ top: Math.max(0, top - h * .4), behavior: smooth && !calm.matches ? 'smooth' : 'auto' });
  }

  /* ── 5 · the ribbon ── */
  const ribbon = (() => {
    let c, x, B = [], rush, days, A, Z, hot, lit, raf = 0, ink = {}, size = [0, 0, 1], last, resize, theme, down = false, hits = [];
    const colours = () => { const s = getComputedStyle(host); ink = { fg: s.getPropertyValue('--sh-fg').trim(), ac: s.getPropertyValue('--ac').trim(), no: s.getPropertyValue('--sh-neg').trim(), sep: s.getPropertyValue('--sh-sep').trim(), dim: s.getPropertyValue('--sh-fg2').trim() }; };
    function fit() {
      const r = c.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1);
      if (!r.width || size[0] === r.width && size[1] === r.height && size[2] === k) return false;
      size = [r.width, r.height, k]; c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); return true;
    }
    const position = t => ((t - M.from) / 36e5 + 5 - A) / (Z - A);
    const pixel = p => Math.min(Math.ceil(size[0]) - 1, Math.floor(p * size[0]));
    /* Keep the silhouette of overlapping strokes. Hit testing still sees every receipt. */
    function columns(list) {
      const bars = new Map();
      for (const b of list) {
        b.p = position(b.o.ts); b.id = pixel(b.p);
        if (!bars.has(b.id) || Math.abs(b.v) > Math.abs(bars.get(b.id).v)) bars.set(b.id, b);
      }
      return bars;
    }
    function strokes() {
      if (!model.base) {
        A = 7; Z = 24; rush = 4; const count = {}; model.base = [];
        for (let i = L.length - 1; i >= 0; i--) {
          const o = L[i]; if (o.ev || !o.v) continue;
          const h = (o.ts - M.from) / 36e5 + 5, k = Math.floor(h);
          A = Math.min(A, k); Z = Math.max(Z, Math.ceil(h)); count[k] = (count[k] || 0) + 1; rush = Math.max(rush, count[k]);
          model.base.push({ o, v: o.v });
        }
      }
      const width = size[0];
      if (model.width !== width) { model.width = width; model.bars = columns(model.base); }
      if (view.width !== width) { view.width = width; view.bars = columns(view.points); }
      hits = view.points;
      return [...model.bars].map(([id, b]) => ({ ...(view.bars.get(id) || b), on: view.bars.has(id) }));
    }
    function aim(o = {}) {
      days = model.days; lit = hot = null; el.tip.hidden = true;
      const old = new Map(o.fresh ? [] : B.map(b => [b.id, b]));
      if (days) {
        const by = new Map(T.map(x => [x.h, x.v])), now = Date.now();
        B = M.days.filter(x => x.f < now).map(x => ({ id: x.d, v: by.get(x.d) ?? 0, on: true }));
        B.forEach((b, i) => { b.p = (i + .5) / B.length; }); hits = B;
      } else B = strokes();
      const max = B.reduce((n, b) => Math.max(n, Math.abs(b.v)), 1);
      B.forEach((b, i) => {
        const was = old.get(b.id); b.h = days ? Math.abs(b.v) / max : Math.max(.05, Math.sqrt(Math.abs(b.v) / max));
        b.c = was ? was.c : 0; b.s = was ? was.s : 0; b.a = was ? was.a : 1; b.d = days ? i / B.length : b.p;
      });
      last = performance.now(); aim.t = o.fresh && !calm.matches ? last : 0; hours(); kick();
    }
    function hours() { const n = days ? B.length : Z - A, st = days ? Math.ceil(n / (size[0] < 480 ? 5 : 8)) : size[0] < 480 ? 4 : 2; let h = ''; for (let i = 0; i < n; i += st) h += `<span style="${!days && size[0] * (1 - i / n) < 34 ? /* the last one stops where the drawing stops */ 'inset-inline-end:0' : `inset-inline-start:${((i + (days ? .5 : 0)) / n * 100).toFixed(3)}%`}">${esc(days ? fmt({ day: 'numeric', month: n > 8 ? 'short' : undefined, weekday: n > 8 ? undefined : 'short' }).format(Dr().dayBounds(B[i].id).from + 432e5) : /* said as the lists under it say it: « 9 h », « 9:00 » */ `${(A + i) % 24}${lang() === 'fr' ? '\u00a0h' : ':00'}`)}</span>`; el.hrs.innerHTML = h; el.hrs.classList.toggle('mid', days); }
    const alpha = b => !b.on ? .13 : lit && (days ? b.id : b.o.group) !== lit.h ? .2 : 1;
    const kick = () => {
      if (!on) return;
      if (calm.matches) { cancelAnimationFrame(raf); raf = 0; B.forEach(b => { b.c = b.h; b.a = alpha(b); b.s = 0; }); paint(); }
      else if (!raf) raf = requestAnimationFrame(step);
    };
    function step(t) {
      raf = 0; if (!on) return; if (calm.matches) return kick(); const dt = Math.min(.034, (t - last) / 1000 || .016); last = t; let live = false; B.forEach((b) => { const wait = aim.t && t - aim.t < b.d * 620, to = wait ? 0 : b.h * (hot && b.id === hot.id ? 1.12 : 1), a = alpha(b); b.s += ((to - b.c) * 190 - b.s * 19) * dt; b.c += b.s * dt; b.a += (a - b.a) * Math.min(1, dt * 12); if (wait || Math.abs(to - b.c) > .002 || Math.abs(b.s) > .01 || Math.abs(a - b.a) > .01) live = true; }); paint(); if (live) kick();
    }
    function paint() {
      const [W0, H0, k] = size; if (!W0) return; x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W0, H0); const rtl = root.dir === 'rtl', n = B.length || 1, bw = days ? Math.min(64, W0 / n * .7) : Math.max(1, Math.min(7, W0 / (Z - A) / rush * .46)), base = H0 - 2, room = H0 - 14; x.fillStyle = ink.sep; x.fillRect(0, base, W0, 1.5);
      const cur = days || !sel ? null : pixel(position(sel.ts)); B.forEach((b) => { const h = Math.max(b.on ? 2 : 1, b.c * room), px = (rtl ? 1 - b.p : b.p) * W0, me = hot && b.id === hot.id || b.id === cur; x.globalAlpha = Math.max(0, Math.min(1, b.a)); x.fillStyle = me ? ink.ac : b.v < 0 ? ink.no : ink.fg; const q = me && !days ? bw + 2.5 : bw, rr = days ? [Math.min(14, q / 3), Math.min(14, q / 3), 0, 0] : [q / 2, q / 2, 0, 0]; x.beginPath(); if (x.roundRect) x.roundRect(px - q / 2, base - h, q, h, rr); else x.rect(px - q / 2, base - h, q, h); x.fill(); }); x.globalAlpha = 1;
    }
    function near(cx) {
      const r = c.getBoundingClientRect(), p = (root.dir === 'rtl' ? r.right - cx : cx - r.left) / r.width;
      let a = 0, z = hits.length;
      while (a < z) { const i = (a + z) >> 1; if (hits[i].p < p) a = i + 1; else z = i; }
      return a && (!hits[a] || p - hits[a - 1].p <= hits[a].p - p) ? hits[a - 1] : hits[a] || null;
    }
    function point(b) { if (!on || b === hot || asking()) return; hot = b; kick(); if (!b) { el.tip.hidden = true; return; } el.tip.hidden = false; el.tip.innerHTML = days ? `<b>${esc(dayText(b.id))}</b>${fig(num(b.v) + ' ' + unit())}` : `<b>${fig(clock(b.o.ts))}</b>${fig(cash(Math.round(b.v * 100)) + ' ' + unit())}`; const r = c.getBoundingClientRect(), p = root.dir === 'rtl' ? 1 - b.p : b.p, half = el.tip.offsetWidth / 2; el.tip.style.transform = `translateX(${Math.max(0, Math.min(r.width - half * 2, p * r.width - half))}px)`; if (!days && wide()) ticket(b.o, { scrub: true }); }
    function wire() {
      c = el.cv; x = c.getContext('2d'); c.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || down) point(near(e.clientX)); }); c.addEventListener('pointerdown', (e) => { down = true; try { c.setPointerCapture(e.pointerId); } catch (_) {} point(near(e.clientX)); });
      const leave = () => { down = false; if (hot) { point(null); if (!days && wide()) ticket(sel, { scrub: true }); } }; c.addEventListener('pointerup', () => { const b = hot; down = false; if (!b) return; if (days) { const x = T.find((q) => q.h === b.id); if (x) { reveal(x, true); fold(x, true); } } else choose(b.o, { from: 'ribbon' }); if (matchMedia('(hover:none)').matches) leave(); }); c.addEventListener('pointerleave', leave); c.addEventListener('pointercancel', leave);
      resize = new ResizeObserver(() => { if (on && fit() && view) aim(); });
      theme = new MutationObserver(() => { if (on && view) { colours(); paint(); } });
    }
    function start() { fit(); colours(); resize.observe(c); theme.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-sc'] }); }
    function stop() { resize.disconnect(); theme.disconnect(); cancelAnimationFrame(raf); raf = 0; B = []; hits = []; down = false; hot = lit = null; el.tip.hidden = true; }
    function band(x) { if (!on || lit === x) return; lit = x; last = performance.now(); kick(); }
    return { wire, start, stop, aim, band, kick };
  })();

  /* ── 6 · the ticket ── */
  const wide = () => innerWidth > 1080;
  function facts(o) {
    const s = o.s, S = sheet(); if (!M.example && S) return S.facts(s); const c = (v) => Math.round(v * 100);
    return { refund: false, items: s.lines.map((l) => ({ name: l.name, qty: l.qty, cents: c(l.total), each: c(l.price), photo: l.photo })), parts: [{ name: M.labels[s.method], cents: c(s.amount), kind: 'money' }], status: 'paid', ref: s.ref, total: c(s.amount), who: s.staff, served: '', client: o.who, kind: s.table ? '' : o.way, where: '', gross: 0, discount: 0, tip: c(s.tip || 0), taken: [1] };
  }
  const cash = (c) => { const v = Math.abs(c) / 100; return (c < 0 ? '−' : '') + num(v, v % 1 ? 2 : 0); };
  function paper(o) {
    look(o); const X = sheet() ? sheet().words() : {}, rows = (A) => A.filter((r) => r[1]).map((r) => `<div><span>${esc(r[0])}</span><b>${r[2] ? r[1] : `<bdi>${esc(r[1])}</bdi>`}</b></div>`).join(''), item = (l) => { const u = photo(l); return `<li>${u ? `<img src="${esc(u)}" alt="">` : ''}<span>${l.qty > 1 ? `<i>${fig(String(l.qty))}</i>` : ''}<bdi>${esc(l.name)}</bdi></span>${l.cents == null ? '' : `<b>${fig(cash(l.cents))}</b>`}</li>`; };
    if (o.ev) { const s = o.s; return `<header><h2>${esc(o.title)}</h2><time>${fig(o.t)}</time></header><p class="op-am mute">${o.amount ? fig(o.amount) + `<em>${esc(unit())}</em>` : ''}</p><p class="op-say">${esc(o.pay)}</p><ul>${o.lines.map((l) => item({ name: l.name, qty: Number(l.qty) || 1 })).join('')}</ul><div class="op-fx">${rows([[w('who'), o.x.who], [w('why'), why(s.reason)], [w('ref'), o.x.refs]])}</div>`; }
    const f = facts(o), s = o.s, S = sheet(), real = !M.example, id = String(s.saleId || s.id || ''), act = [];
    if (!f.refund) { act.push(['print', w('print'), 'print', real && !id]); if (real) { act.push(['pdf', w('pdf'), 'pdf', !id]); if (S) act.push(['send', w('send'), 'send']); } }
    const fix = real && window.Kiwi.saleMethod && window.Kiwi.saleMethod.eligible(s), can = real && S && S.cancellable(s), extra = [fix ? ['fix', X.fix] : null, can ? ['cancel', X.cancel, 'dn'] : null, M.example ? ['repay', w('repay')] : null].filter(Boolean), lines = f.items.length ? f.items : f.label && !f.refund && f.label !== o.title ? [{ name: f.label, qty: 1, cents: f.total }] : [];
    return `<header><h2>${esc(o.title)}</h2><time>${fig(o.t)}</time></header><p class="op-am${o.v < 0 ? ' dn' : ''}">${fig(cash((o.v < 0 ? -1 : 1) * f.total))}<em>${esc(unit())}</em></p>${f.status !== 'paid' || o.done ? `<p class="op-say${o.done ? ' dn' : ''}">${esc(o.done ? w('refunded') : X[f.status] || '')}</p>` : ''}
      ${lines.length ? `<ul>${lines.map(item).join('')}</ul>` : ''}<div class="op-fx">${rows([[X.gross, f.discount > 0 ? fig(cash(f.gross)) : '', 1], [X.discount, f.discount > 0 ? fig(cash(-f.discount)) : '', 1], [X.tip, f.tip > 0 ? fig(cash(f.tip)) : '', 1], ...f.parts.map((p) => [p.name, f.parts.length > 1 ? fig(cash(p.cents)) : `<bdi>${icon(o.how)}</bdi>`, 1])])}</div>
      <div class="op-fx">${rows([[f.refund ? X.byRefund : X.by || w('who'), f.who], [X.served, f.served], [X.client, f.client], [X.kind, f.kind], [X.where, f.where], [w('orig'), f.refund ? s.originalRef : ''], [w('why'), f.refund ? why(s.reason) : ''], [w('ref'), f.ref]])}</div>
      ${act.length ? `<nav>${act.map((a) => `<button type="button" data-do="${a[0]}"${a[3] ? ` disabled title="${esc(w('sync'))}"` : ''}>${icon(a[2])}<span>${esc(a[1])}</span></button>`).join('')}</nav>` : ''}<p class="op-st" role="status"></p>${extra.length ? `<p class="op-ex">${extra.map((a) => `<button type="button" data-do="${a[0]}" class="${a[2] || ''}">${esc(a[1])}</button>`).join('')}</p>` : ''}`;
  }
  /* a reason written by a person is shown as written; a code of the program is said in words, or not at all */
  const why = (r) => { const t = String(r || '').trim(); return t === 'dashboard-cancel' ? w('desk') : /^[a-z]+(?:[-_][a-z]+)*$/.test(t) && !/\s/.test(t) ? '' : t; };
  let shown = null, inked = '', coming = false, modal = false, opener = null, confirming = 0, resetDrag;
  function ticket(o, k = {}) {
    if (asking() || o === shown && !k.force) return; const was = shown; shown = o; const p = el.paper, ink = o ? paper(o) : '', same = !!(was && o && was.id === o.id), put = () => { if (k.force || !same || ink !== inked || !p.firstChild) p.innerHTML = ink; inked = ink; }; if (!o) { el.t.classList.toggle('none', true); if (!wide()) drop(); return; } el.t.classList.remove('none');
    /* the page is arriving: enter() prints it, once. The same receipt said again never stops a paper on its way out. */
    if (coming) { put(); return; }
    if (k.scrub || k.quiet && was || calm.matches || !g() || !wide()) { if (g() && !(k.quiet && same)) { g().killTweensOf(p); p.style.transform = ''; } put(); return; }
    /* the last one falls, the next one prints */
    if (was) { const q = p.cloneNode(true); q.classList.add('off'); q.inert = true; p.after(q); g().to(q, { yPercent: 108, rotation: root.dir === 'rtl' ? -3 : 3, opacity: 0, duration: .5, ease: 'power2.in', onComplete: () => q.remove() }); } put(); print();
  }
  /* one sheet, one movement: it comes out of the slot already written */
  function print(late = 0) { const p = el.paper; g().killTweensOf(p); g().fromTo(p, { yPercent: -103, force3D: true }, { yPercent: 0, duration: .9, delay: late, ease: 'power3.out', clearProps: 'transform' }); }
  function choose(o, k = {}) { if (!on || !o || asking() || !view.where.has(o)) return; cancelChoice(); sel = cur = o; mark(); ribbon.kick(); if (k.from === 'ribbon' || k.go) reveal(o, true); if (wide()) ticket(o); else lift(o); }
  /* on a phone it rises from the bottom and follows the finger down */
  function contain(e) {
    if (!modal || document.querySelector('dialog[open]')) return;
    if (e.type === 'focusin') { if (!el.t.contains(e.target)) $('.op-x', el.t).focus({ preventScroll: true }); return; }
    if (e.key !== 'Tab') return;
    const buttons = $$('button:not([disabled]):not([tabindex="-1"])', el.t).filter(b => !b.hidden && !b.closest('[inert]') && !b.classList.contains('op-grip'));
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (first && (e.shiftKey ? document.activeElement === first : document.activeElement === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus({ preventScroll: true }); }
  }
  function lift(o) {
    if (!modal) opener = document.activeElement; modal = true;
    el.t.classList.remove('none'); el.paper.innerHTML = paper(o); shown = o; el.t.classList.add('up'); root.classList.add('sk-lift'); el.t.setAttribute('aria-modal', 'true'); el.veil.hidden = false;
    document.addEventListener('keydown', contain, true); document.addEventListener('focusin', contain, true);
    if (g() && !calm.matches) { g().killTweensOf([el.t, el.veil]); g().fromTo(el.t, { yPercent: 104 }, { yPercent: 0, y: 0, duration: .62, ease: 'expo.out' }); g().fromTo(el.veil, { opacity: 0 }, { opacity: 1, duration: .3 }); }
    $('.op-x', el.t).focus({ preventScroll: true });
  }
  function drop(now = false) {
    const active = modal; if (!active && !now) return;
    modal = false; resetDrag(); document.removeEventListener('keydown', contain, true); document.removeEventListener('focusin', contain, true);
    root.classList.remove('sk-lift'); el.t.removeAttribute('aria-modal');
    if (g()) g().killTweensOf([el.t, el.veil]);
    const end = () => { el.t.classList.remove('up'); if (g() && !el.veil.hidden) g().set([el.t, el.veil], { clearProps: 'transform,opacity' }); el.veil.hidden = true; };
    if (now || !g() || calm.matches) end(); else { g().to(el.veil, { opacity: 0, duration: .25 }); g().to(el.t, { yPercent: 104, duration: .34, ease: 'power3.in', onComplete: end }); }
    if (active) {
      const back = opener && opener.isConnected && host.contains(opener) && !el.t.contains(opener) && !opener.disabled ? opener : el.list;
      opener = null; back.focus({ preventScroll: true }); if (document.activeElement !== back) el.list.focus({ preventScroll: true });
      if (!wide()) { shown = null; if (asking()) finish(); }
    }
  }
  function drag() { let y0 = 0, d = 0, t0 = 0, live = false; resetDrag = () => { live = false; }; const grip = $('.op-grip', el.t); grip.addEventListener('pointerdown', (e) => { if (!modal || !g()) return; live = true; y0 = e.clientY; t0 = e.timeStamp; d = 0; grip.setPointerCapture(e.pointerId); }); grip.addEventListener('pointermove', (e) => { if (!live) return; d = Math.max(-14, e.clientY - y0); g().set(el.t, { y: d }); }); const up = (e) => { if (!live) return; live = false; if (d > 120 || d > 24 && d / Math.max(1, e.timeStamp - t0) > .55) drop(); else g().to(el.t, { y: 0, duration: .5, ease: 'elastic.out(1,.8)' }); }; grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up); }

  /* what a ticket can do: always the shipped action */
  function finish(keep = false) {
    confirming++; el.paper.inert = false; el.paper.classList.remove('asks');
    const next = queued; queued = null;
    if (next && on) take(...next);
    if (keep && shown && on) {
      ticket(shown, { force: true, scrub: true });
      ($('[data-do=cancel]', el.paper) || (modal ? $('.op-x', el.t) : el.list)).focus({ preventScroll: true });
    }
  }
  function act(b) {
    const o = shown, k = b.dataset.do, s = o && o.s, A = window.Kiwi.handlers, say = (t) => { const e = $('.op-st', el.paper); if (e) e.textContent = t; }; if (!o) return; const id = String(s.saleId || s.id || '');
    if (k === 'print' && !M.example) A['sale-invoice-print'](null, id); if (k === 'pdf') A['sale-invoice-pdf'](null, id); if (k === 'send') sheet().send(s); if (k === 'fix') window.Kiwi.saleMethod.open(s.cursor); if (k === 'repay') say(w('repayS'));
    if (k === 'print' && M.example) { b.disabled = true; say(w('sending')); const P = window.KiwiPrinter; Promise.resolve(P && P.printReceipt ? P.printReceipt({ shop: 'Kiwi · ' + w('demo'), ref: s.ref, date: o.t, lines: s.lines.map((l) => ({ name: l.name, qty: l.qty, price: num(l.total, 2) + ' MAD' })), total: num(s.amount, 2) + ' MAD', method: o.pay, openDrawer: false }) : null).then((r) => say(w(r && r.ok ? 'sent' : 'noPrinter')), () => say(w('noPrinter'))).finally(() => { b.disabled = false; }); }
    if (k === 'cancel') { cancelChoice(); sel = o; const X = sheet().words(), n = $('.op-ex', el.paper); el.paper.classList.add('asks'); n.innerHTML = `<span class="op-q" role="group" aria-label="${esc(X.ask)}"><b>${esc(X.ask)}</b><small>${esc(sheet().tell(s))}</small><i role="alert"></i><button type="button" data-do="keep">${esc(X.keep)}</button><button type="button" data-do="yes" class="no">${esc(X.yes)}</button></span>`; $('[data-do=keep]', n).focus(); n.scrollIntoView({ block: 'nearest' }); if (g() && !calm.matches) g().from(n.firstElementChild, { y: 18, opacity: 0, duration: .45, ease: 'expo.out', clearProps: 'all' }); }
    if (k === 'keep') finish(true);
    if (k === 'yes') {
      const X = sheet().words(), mine = ++confirming; b.disabled = true; b.textContent = X.busy; el.paper.inert = true;
      if (modal) $('.op-x', el.t).focus({ preventScroll: true });
      sheet().cancel(s.cursor).then(() => {
        if (!on || mine !== confirming) return;
        if (wide()) { sel = null; tear(); } else drop(); finish(); load();
      }, e => {
        if (!on || mine !== confirming) return;
        el.paper.inert = false; const m = $('.op-q [role=alert]', el.paper); if (m) m.textContent = e.text;
        if (e.final) b.remove(); else { b.disabled = false; b.textContent = X.yes; }
        $('[data-do=keep]', el.paper).focus();
      });
    }
  }
  function tear() { if (!g() || calm.matches) return; const p = el.paper, q = p.cloneNode(true); q.classList.add('off'); q.inert = true; p.after(q); shown = null; g().to(q, { rotation: -9, x: -40, yPercent: 120, opacity: 0, duration: .8, ease: 'power2.in', onComplete: () => q.remove() }); }

  /* ── 7 · the page ── */
  function mount(h) {
    host = h; sc = h.closest('.sk-in'); h.innerHTML = `<div class="op-top"><label class="op-find">${icon('find')}<input type="search" autocomplete="off" enterkeyhint="search"></label><button type="button" class="ns-l" data-action="export-xlsx">${icon('down')}<span></span></button><button type="button" class="ns-l" data-action="past-sales-open" hidden>${icon('past')}<span></span></button></div>
      <div class="op-bar"><div class="sk-mode op-per" data-lens-demo role="group">${['aujourdhui', 'hier', 'septJours', 'trenteJours', 'personnalise'].map((r) => `<button type="button" data-lens-item data-r="${r}"></button>`).join('')}</div><div class="op-chips" role="group"></div></div>
      <div class="op-two"><div class="op-l"><div class="op-figs"></div><div class="op-rb"><canvas role="img"></canvas><p class="op-tip" hidden></p><div class="op-hrs" aria-hidden="true"></div></div><p class="op-note" role="status" hidden></p><section class="op-now no"></section><div class="op-list" role="tree" tabindex="0"></div><div class="op-void" hidden></div></div><i class="op-veil" hidden></i><aside class="op-t none" role="dialog"><i class="op-slot"></i><button type="button" class="op-grip" tabindex="-1" aria-hidden="true"></button><button type="button" class="op-x">${icon('x')}</button><div class="op-out"><div class="op-paper"></div></div></aside></div>`;
    el = { find: $('.op-find input', h), per: $('.op-per', h), chips: $('.op-chips', h), figs: $('.op-figs', h), cv: $('canvas', h), tip: $('.op-tip', h), hrs: $('.op-hrs', h), note: $('.op-note', h), list: $('.op-list', h), void: $('.op-void', h), now: $('.op-now', h), t: $('.op-t', h), paper: $('.op-paper', h), veil: $('.op-veil', h) }; words(); ribbon.wire(); drag();
    sc.addEventListener('scroll', () => { if (on && !scroll) scroll = requestAnimationFrame(() => { scroll = 0; see(); }); }, { passive: true });
    resize = new ResizeObserver(() => {
      if (!on || !view) return;
      if (wide() && el.t.classList.contains('up')) drop(true);
      else if (!wide() && !modal && asking()) finish();
      see(); trim(el.list);
    });
    el.find.addEventListener('input', () => { cancelChoice(); clearTimeout(typing); typing = setTimeout(() => { F.q = el.find.value; if (on && M) sift(); }, L.length > 4000 ? 180 : 40); });
    h.addEventListener('click', (e) => {
      const b = e.target.closest('button,.op-row,.op-hd,.op-veil'); if (!b) return; const r = b.getBoundingClientRect(), D = b.dataset; if (b.matches('.op-row')) { choose(who.get(b)); return; } if (b.matches('.op-hd')) { const x = who.get(b); cur = x; fold(x, !x.open); mark(); return; } if (b.matches('.op-veil,.op-x')) { drop(); return; } if (D.do) { act(b); return; }
      if (D.r === 'personnalise') { H().calendar(b); return; } if (D.r) { K().setDateRange(D.r); return; } if (D.again != null) { window.Kiwi.handlers['sales-activity-retry'](); return; } if (D.clear != null) { F = { kind: 'all', pay: '', q: '' }; el.find.value = ''; chips(); sift({}); return; }
      if (D.kind || D.pay != null) { if (D.kind) { F.kind = F.kind === D.kind ? 'all' : D.kind; F.pay = ''; } else { F.kind = 'all'; F.pay = F.pay === D.pay ? '' : D.pay; } chips(); sift({}); if (g() && !calm.matches) g().fromTo(el.list, { opacity: .35 }, { opacity: 1, duration: .35, ease: 'power1.out', clearProps: 'opacity' }); window.KiwiSky.ripple(r.left + r.width / 2, r.top, .5); }
    });
    /* the arrows walk what is on the page: an hour, then its orders if it is open; right opens, left closes */
    el.list.addEventListener('pointerdown', () => el.list.classList.remove('kb'));
    el.list.addEventListener('keydown', (e) => {
      el.list.classList.add('kb');
      const A = T.flatMap((x) => (x.open ? [x, ...x.L] : [x])), i = A.indexOf(cur), rtl = root.dir === 'rtl', k = rtl ? { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' }[e.key] || e.key : e.key, n = { ArrowDown: i + 1, ArrowUp: i - 1, PageDown: i + 8, PageUp: i - 8, Home: 0, End: A.length - 1 }[k], go = k === 'Enter' || k === ' ', x = cur && (cur.L ? cur : view.where.get(cur)?.g); let to = n == null ? null : A[Math.max(0, Math.min(A.length - 1, n))];
      if (x && cur === x && (go || k === 'ArrowRight' && !x.open || k === 'ArrowLeft' && x.open)) { e.preventDefault(); fold(x, !x.open); return; } if (x && cur !== x && k === 'ArrowLeft') to = x; if (x && cur === x && k === 'ArrowRight') to = x.L[0];
      if (to) { e.preventDefault(); if (run) run.progress(1); cur = to; if (!to.L) sel = to; reveal(to); see(); mark(); ribbon.band(to.L ? to : null); ribbon.kick(); if (!to.L && wide()) ticket(to, { scrub: true }); return; }
      if (go && cur) { e.preventDefault(); if (wide()) { const b = $('nav button', el.paper); if (b) b.focus(); } else lift(cur); }
    });
    el.list.addEventListener('focus', () => { if (!cur && el.list.matches(':focus-visible')) { cur = T[0] || null; el.list.classList.add('kb'); mark(); } }); el.list.addEventListener('blur', () => { ribbon.band(null); if (cur && cur.L) { cur = null; mark(); } });
    /* resting on an hour lights its strokes on the ribbon */
    el.list.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') { const b = e.target.closest('.op-hd'); ribbon.band(b ? who.get(b) : null); } }); el.list.addEventListener('pointerleave', () => ribbon.band(null));
    load.page = true; K().subscribe(load); document.addEventListener('kiwi:arrived', () => { if (on) load(); }); addEventListener('kiwi:home-model', () => { if (on) load(); }); addEventListener('kiwi:langchange', () => { words(); sig = ''; if (on) load(); }); ['kiwi:venuechange', 'kiwi-menu-change'].forEach((n) => addEventListener(n, () => { clearTimeout(gathering); gathering = 0; photos = null; photoRevision++; }));
  }
  function words() { if (!host) return; $('.op-find', host).setAttribute('aria-label', w(food() ? 'find' : 'findS')); el.find.placeholder = w(food() ? 'find' : 'findS'); $('[data-action=export-xlsx] span', host).textContent = w('xls'); $('[data-action=past-sales-open] span', host).textContent = w('past'); $$('[data-r]', el.per).forEach((b) => { b.textContent = w(b.dataset.r === 'personnalise' ? 'cal' : b.dataset.r); }); el.cv.setAttribute('aria-label', w('ribbon')); el.list.setAttribute('aria-label', w('list')); el.t.setAttribute('aria-label', w('ref')); $('.op-x', el.t).setAttribute('aria-label', w('close')); }

  Object.assign(window.KiwiSkyPages, { transactions: {
    photo,
    title: () => { const v = window.KiwiVenue && window.KiwiVenue.getVocab && window.KiwiVenue.getVocab('navOrders'); return v || ($('.sidebar [data-nav="transactions"] span') || {}).textContent || w(food() ? 't' : 'ts'); },
    mount,
    /* the sheet has risen: the page draws itself, all at once, in the order it is read */
    enter(arg) { visit++; on = true; sig = ''; model = view = M = null; resize.observe(sc); ribbon.start(); fresh = true; opened.clear(); cur = null; F = { kind: 'all', pay: '', q: '' }; el.find.value = ''; sel = null; shown = null; sc.scrollTop = 0; coming = true; try { load(); } finally { coming = false; } if (arg) this.ask(arg);
      if (!view) return; if (!g() || calm.matches) return; g().fromTo([$('.op-top', host), ...$('.op-bar', host).children, ...el.figs.children, $('.op-rb', host), el.now], { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: .8, stagger: .05, ease: 'expo.out', clearProps: 'transform,opacity' }); const hours = [...el.list.children].slice(0, 14).flatMap((n) => [...n.children]); if (hours.length) g().fromTo(hours, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: .8, stagger: .022, delay: .16, ease: 'expo.out', clearProps: 'transform,opacity' }); if (wide() && shown) { g().fromTo($('.op-slot', host), { scaleX: .2, opacity: 0 }, { scaleX: 1, opacity: 1, duration: .6, delay: .1, ease: 'expo.out', clearProps: 'transform,opacity' }); print(.42); } },
    /* Home sends the receipt key. Only older callers need a time and amount. */
    ask(x) {
      /* one kind of line, on the period that is chosen: what was given back, asked by the home page */ if (typeof x === 'string') { /* none of that kind in these books: everything is shown, never an empty page */ F = { kind: M && !model.kinds[x] ? 'all' : x, pay: '', q: '' }; el.find.value = ''; if (M) { cancelChoice(); chips(); sift(); } return; }
      cancelChoice(); if (!on || !M) return; const id = x.id != null && x.id !== '' ? String(x.id) : '';
      if (!id && (x.q || x.pay)) { F = { kind: 'all', pay: x.pay && M.methods.some((m) => m.id === x.pay) ? x.pay : '', q: x.q || '' }; el.find.value = F.q; chips(); sift(); return; }
      let o;
      if (id) { o = model.ids.get(id); if (!o || o.ev) o = model.sales.get(id); }
      if (!o && (x.at || x.ts)) {
        const [t, v] = x.at ? x.at.split('|') : ['', x.v], same = L.filter(q => !q.ev && (x.ts ? q.ts === x.ts : look(q).t === t) && Math.abs(Math.abs(q.v) - v) < .005);
        if (!id || same.length === 1) o = same[0]; /* a key that is not in the books never opens somebody else's receipt */
      }
      if (!o) return;
      if (!view.where.has(o)) { F = { kind: 'all', pay: '', q: '' }; el.find.value = ''; chips(); sift(); }
      const mine = visit, key = o.id;
      pending = setTimeout(() => { pending = 0; if (on && mine === visit) choose(model.ids.get(key), { go: true }); }, calm.matches ? 0 : 480);
    },
    leave() {
      on = false; visit++; cancelChoice(); clearTimeout(typing); cancelAnimationFrame(scroll); scroll = 0; cancelAnimationFrame(indexing);
      if (gathering) { clearTimeout(gathering); gathering = 0; photos = null; }
      resize.disconnect(); ribbon.stop(); if (run) run.progress(1);
      queued = null; drop(true); finish(); if (g()) g().killTweensOf($$('*', host));
      host.getAnimations?.({ subtree: true }).forEach(a => a.cancel()); $$('.op-paper.off', host).forEach(n => n.remove());
    },
    /* Escape closes the ticket first */
    back() { if (modal) { drop(); return true; } if (el.paper && el.paper.classList.contains('asks')) { finish(true); return true; } if (document.activeElement === el.find && el.find.value) { el.find.value = ''; F.q = ''; sift(); return true; } return false; },
    get state() { return { M, L, V, T, F, sel }; }
  } });
})();
