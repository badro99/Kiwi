/* Kiwi · what waits for the owner, on the home page under the living sky.
 *
 * The bell says what happened or broke. This says what is next and needs a person: an order nobody has accepted, a booking to answer, a table that
 * has not come, someone who has not clocked in, a cheque to take to the bank or about to be cashed, a delivery, linen
 * past its date, dishes taken off sale, expenses without their receipt at the end of the month. Three at most, the most
 * urgent first; the others are folded. Nothing waits: the block is not there.
 *
 * weigh() is pure: facts in, lines out, in order. facts() reads the shop's own records, and says nothing about what it
 * cannot read (a cheque list that did not answer is not an empty one). Drawn by sheet.js (its « due » part).
 * tools/sky-due-test.mjs */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const MIN = 6e4, HOUR = 36e5, DAY = 864e5, W = {
    fr: { t: 'Ce qui vous attend', more: 'Et\u00a0{n}\u00a0autres', more1: 'Et 1 autre', less: 'Réduire', and: ' et ', oth: '{a} et\u00a0{n}\u00a0autres', p: '{n} personnes', p1: '1 personne', today: 'aujourd’hui à {h}', tomorrow: 'demain à {h}', on: '{d} à {h}', tdy: 'aujourd’hui', tmr: 'demain', since: 'depuis le {d}', the: 'le {d}',
      asks1: 'Une réservation à confirmer', asks: '{n} réservations à confirmer', asksF: 'La première : {x}', asksA: 'Répondre',
      late1: '{who} n’est pas encore là', late: '{n} tables ne sont pas encore là', lateS: 'Table de {p} prévue à {h}', lateA: 'Voir la table', lateAs: 'Voir les tables',
      crew1: '{who} n’a pas encore pointé', crew: '{n} personnes n’ont pas encore pointé', crewS: 'Prise de service prévue à {h}', crewA: 'Voir l’équipe',
      keep: '{v} à garder en banque', keep1: '{k} pour {who}, {d}', keepN: '{n} paiements seront présentés d’ici {d}', keepT: '{n} paiements seront présentés aujourd’hui', byTmr: 'demain', byDay: 'le {d}', cheque: 'Chèque', lcn: 'Traite', keepA: 'Voir les chèques',
      bank: '{v} à déposer en banque', bank1: 'Chèque {of}{who}, {d}', bankN: '{n} chèques arrivés à leur date', bankA: 'Déposer',
      owe: '{v} impayés', owe1: 'Facture {of}{who}, échue {d}', owe0: 'Une facture échue {d}', oweN: '{n} factures échues, la plus ancienne {d}', oweA: 'Voir la facture', oweAs: 'Voir les factures',
      truck1: 'Une livraison attendue aujourd’hui', truck: '{n} livraisons attendues aujourd’hui', truckL1: 'Une livraison en retard', truckL: '{n} livraisons en retard', truckS: '{who}, attendue le {d}', truckA: 'Réceptionner',
      wash1: 'Un bon en retard', wash: '{n} bons en retard', washS: 'La date promise est passée', washA: 'Voir les bons', ready1: 'Un bon prêt', ready: '{n} bons prêts', readyS: 'Client pas encore prévenu', readySs: 'Clients pas encore prévenus', readyA: 'Prévenir',
      wait1: 'Une commande attend d’être acceptée', wait: '{n} commandes attendent d’être acceptées', waitS: '{where}, depuis {m} min', waitA: 'Voir la commande', waitAs: 'Voir les commandes', fire1: 'Une commande tarde en cuisine', fire: '{n} commandes tardent en cuisine',
      off1: 'Un plat retiré de la vente', off: '{n} plats retirés de la vente', offA: 'Voir la carte',
      bare1: 'Une dépense sans ticket ce mois-ci', bare: '{n} dépenses sans ticket ce mois-ci', bareS: '{v} à justifier avant la clôture du mois', bareA: 'Retrouver les tickets' },
    en: { t: 'What needs you', more: 'And {n} more', more1: 'And 1 more', less: 'Show less', and: ' and ', oth: '{a} and\u00a0{n}\u00a0others', p: '{n} people', p1: '1 person', today: 'today at {h}', tomorrow: 'tomorrow at {h}', on: '{d} at {h}', tdy: 'today', tmr: 'tomorrow', since: 'since {d}', the: 'on {d}',
      asks1: 'A booking to confirm', asks: '{n} bookings to confirm', asksF: 'First: {x}', asksA: 'Answer',
      late1: '{who} has not arrived yet', late: '{n} tables have not arrived yet', lateS: 'Table for {p}, booked at {h}', lateA: 'See the table', lateAs: 'See the tables',
      crew1: '{who} has not clocked in yet', crew: '{n} people have not clocked in yet', crewS: 'Due to start at {h}', crewA: 'See the team',
      keep: 'Keep {v} in the bank', keep1: '{k} to {who}, {d}', keepN: '{n} payments will be presented by {d}', keepT: '{n} payments will be presented today', byTmr: 'tomorrow', byDay: '{d}', cheque: 'Cheque', lcn: 'Bill', keepA: 'See the cheques',
      bank: '{v} to take to the bank', bank1: 'Cheque from {who}, {d}', bankN: '{n} cheques have reached their date', bankA: 'Deposit',
      owe: '{v} unpaid', owe1: 'Invoice to {who}, due {d}', owe0: 'An invoice, due {d}', oweN: '{n} invoices past their date, the oldest {d}', oweA: 'See the invoice', oweAs: 'See the invoices',
      truck1: 'A delivery expected today', truck: '{n} deliveries expected today', truckL1: 'A delivery is late', truckL: '{n} deliveries are late', truckS: '{who}, expected on {d}', truckA: 'Receive it',
      wash1: 'A ticket is late', wash: '{n} tickets are late', washS: 'The promised date has passed', washA: 'See the tickets', ready1: 'A ticket is ready', ready: '{n} tickets are ready', readyS: 'Customer not told yet', readySs: 'Customers not told yet', readyA: 'Tell them',
      wait1: 'An order is waiting to be accepted', wait: '{n} orders are waiting to be accepted', waitS: '{where}, for {m} min', waitA: 'See the order', waitAs: 'See the orders', fire1: 'An order is slow in the kitchen', fire: '{n} orders are slow in the kitchen',
      off1: 'A dish taken off sale', off: '{n} dishes taken off sale', offA: 'See the menu',
      bare1: 'An expense without a receipt this month', bare: '{n} expenses without a receipt this month', bareS: '{v} to support before the month closes', bareA: 'Find the receipts' },
    ar: { t: 'ما ينتظرك', more: 'و{n} أخرى', more1: 'وواحد آخر', less: 'عرض أقل', and: ' و', oth: '{a} و{n} آخرون', p: '{n} أشخاص', p1: 'شخص واحد', today: 'اليوم على {h}', tomorrow: 'غدًا على {h}', on: '{d} على {h}', tdy: 'اليوم', tmr: 'غدًا', since: 'منذ {d}', the: 'يوم {d}',
      asks1: 'حجز ينتظر تأكيدك', asks: 'حجوزات تنتظر تأكيدك: {n}', asksF: 'أولها: {x}', asksA: 'الرد',
      late1: 'لم يصل بعد: {who}', late: 'طاولات لم يصل أصحابها بعد: {n}', lateS: 'طاولة لـ {p} على {h}', lateA: 'عرض الطاولة', lateAs: 'عرض الطاولات',
      crew1: 'لم يسجل حضوره بعد: {who}', crew: 'لم يسجلوا حضورهم بعد: {n}', crewS: 'بداية العمل على {h}', crewA: 'عرض الفريق',
      keep: 'احتفظ في البنك بـ {v}', keep1: '{k} لفائدة {who}، {d}', keepN: 'دفعات ستُقدَّم حتى {d}: {n}', keepT: 'دفعات ستُقدَّم اليوم: {n}', byTmr: 'الغد', byDay: 'يوم {d}', cheque: 'شيك', lcn: 'كمبيالة', keepA: 'عرض الشيكات',
      bank: '{v} للإيداع في البنك', bank1: 'شيك من {who}، {d}', bankN: 'شيكات حان أجلها: {n}', bankA: 'إيداع',
      owe: '{v} غير مؤداة', owe1: 'فاتورة {who}، حل أجلها {d}', owe0: 'فاتورة حل أجلها {d}', oweN: 'فواتير حل أجلها: {n}، أقدمها {d}', oweA: 'عرض الفاتورة', oweAs: 'عرض الفواتير',
      truck1: 'توريد منتظر اليوم', truck: 'توريدات منتظرة اليوم: {n}', truckL1: 'توريد متأخر', truckL: 'توريدات متأخرة: {n}', truckS: '{who}، كان منتظرًا يوم {d}', truckA: 'استلام',
      wash1: 'وصل متأخر', wash: 'وصولات متأخرة: {n}', washS: 'مر التاريخ الموعود', washA: 'عرض الوصولات', ready1: 'وصل جاهز', ready: 'وصولات جاهزة: {n}', readyS: 'لم يتم إخبار الزبون بعد', readySs: 'لم يتم إخبار الزبناء بعد', readyA: 'إخبارهم',
      wait1: 'طلب ينتظر القبول', wait: 'طلبات تنتظر القبول: {n}', waitS: '{where}، منذ {m} د', waitA: 'عرض الطلب', waitAs: 'عرض الطلبات', fire1: 'طلب متأخر في المطبخ', fire: 'طلبات متأخرة في المطبخ: {n}',
      off1: 'طبق غير معروض للبيع', off: 'أطباق غير معروضة للبيع: {n}', offA: 'عرض القائمة',
      bare1: 'مصروف بدون وصل هذا الشهر', bare: 'مصاريف بدون وصل هذا الشهر: {n}', bareS: '{v} للتبرير قبل إغلاق الشهر', bareA: 'إيجاد الوصولات' }
  };
  /* Material Symbols (assets/icons/material/), as they are */
  const I = { owe: 'M240-80q-50 0-85-35t-35-85v-120h120v-560l60 60 60-60 60 60 60-60 60 60 60-60 60 60 60-60 60 60 60-60v680q0 50-35 85t-85 35H240Zm480-80q17 0 28.5-11.5T760-200v-560H320v440h360v120q0 17 11.5 28.5T720-160ZM360-600v-80h240v80H360Zm0 120v-80h240v80H360Zm320-120q-17 0-28.5-11.5T640-640q0-17 11.5-28.5T680-680q17 0 28.5 11.5T720-640q0 17-11.5 28.5T680-600Zm0 120q-17 0-28.5-11.5T640-520q0-17 11.5-28.5T680-560q17 0 28.5 11.5T720-520q0 17-11.5 28.5T680-480ZM240-160h360v-80H200v40q0 17 11.5 28.5T240-160Zm-40 0v-80 80Z', asks: 'M438-226 296-368l58-58 84 84 168-168 58 58-226 226ZM200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-80h80v80h320v-80h80v80h40q33 0 56.5 23.5T840-720v560q0 33-23.5 56.5T760-80H200Zm0-80h560v-400H200v400Zm0-480h560v-80H200v80Zm0 0v-80 80Z', late: 'm612-292 56-56-148-148v-184h-80v216l172 172ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-400Zm0 320q133 0 226.5-93.5T800-480q0-133-93.5-226.5T480-800q-133 0-226.5 93.5T160-480q0 133 93.5 226.5T480-160Z', crew: 'M367-527q-47-47-47-113t47-113q47-47 113-47t113 47q47 47 47 113t-47 113q-47 47-113 47t-113-47ZM160-160v-112q0-34 17.5-62.5T224-378q62-31 126-46.5T480-440q66 0 130 15.5T736-378q29 15 46.5 43.5T800-272v112H160Zm80-80h480v-32q0-11-5.5-20T700-306q-54-27-109-40.5T480-360q-56 0-111 13.5T260-306q-9 5-14.5 14t-5.5 20v32Zm296.5-343.5Q560-607 560-640t-23.5-56.5Q513-720 480-720t-56.5 23.5Q400-673 400-640t23.5 56.5Q447-560 480-560t56.5-23.5ZM480-640Zm0 400Z', keep: 'M200-280v-280h80v280h-80Zm240 0v-280h80v280h-80ZM80-120v-80h800v80H80Zm600-160v-280h80v280h-80ZM80-640v-80l400-200 400 200v80H80Zm178-80h444-444Zm0 0h444L480-830 258-720Z', truck: 'M155-195q-35-35-35-85H40v-440q0-33 23.5-56.5T120-800h560v160h120l120 160v200h-80q0 50-35 85t-85 35q-50 0-85-35t-35-85H360q0 50-35 85t-85 35q-50 0-85-35Zm113.5-56.5Q280-263 280-280t-11.5-28.5Q257-320 240-320t-28.5 11.5Q200-297 200-280t11.5 28.5Q223-240 240-240t28.5-11.5ZM120-360h32q17-18 39-29t49-11q27 0 49 11t39 29h272v-360H120v360Zm628.5 108.5Q760-263 760-280t-11.5-28.5Q737-320 720-320t-28.5 11.5Q680-297 680-280t11.5 28.5Q703-240 720-240t28.5-11.5ZM680-440h170l-90-120h-80v120ZM360-540Z', wash: 'M120-160q-17 0-28.5-11.5T80-200q0-10 4-18.5T96-232l344-258v-70q0-17 12-28.5t29-11.5q25 0 42-18t17-43q0-25-17.5-42T480-720q-25 0-42.5 17.5T420-660h-80q0-58 41-99t99-41q58 0 99 40.5t41 98.5q0 47-27.5 84T520-526v36l344 258q8 5 12 13.5t4 18.5q0 17-11.5 28.5T840-160H120Zm120-80h480L480-420 240-240Z', off: 'M280-80v-366q-51-14-85.5-56T160-600v-280h80v280h40v-280h80v280h40v-280h80v280q0 56-34.5 98T360-446v366h-80Zm400 0v-320H560v-280q0-83 58.5-141.5T760-880v800h-80Z', bare: 'M240-80q-50 0-85-35t-35-85v-120h120v-560l60 60 60-60 60 60 60-60 60 60 60-60 60 60 60-60 60 60 60-60v680q0 50-35 85t-85 35H240Zm480-80q17 0 28.5-11.5T760-200v-560H320v440h360v120q0 17 11.5 28.5T720-160ZM360-600v-80h240v80H360Zm0 120v-80h240v80H360Zm320-120q-17 0-28.5-11.5T640-640q0-17 11.5-28.5T680-680q17 0 28.5 11.5T720-640q0 17-11.5 28.5T680-600Zm0 120q-17 0-28.5-11.5T640-520q0-17 11.5-28.5T680-560q17 0 28.5 11.5T720-520q0 17-11.5 28.5T680-480ZM240-160h360v-80H200v40q0 17 11.5 28.5T240-160Zm-40 0v-80 80Z' }, ICON = { bank: 'keep', slow: 'truck', ready: 'wash', wait: 'late', fire: 'late' };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => W[lang()][k].replace(/ \{h\}/g, '\u00a0{h}').replace(/\{(\w+)\}/g, (_, x) => o[x]), stuck = (t) => t.replace(/(\d) (?=\p{L})/gu, '$1\u00a0');
  const iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, add = (day, n) => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };

  /* ── facts in, lines out ──
   * F: { now, today, bookings, arrive, team, cheques, orders, wash, off, bare } ; what is null is not known. */
  function weigh(F) {
    const O = [], put = (k, rank, page, o) => O.push({ k, rank, page, ...o }), now = F.now, B = F.bookings || [], sum = (L) => L.reduce((n, c) => n + (+c.amountCents || 0), 0);
    const asks = B.filter((b) => b.status === 'requested' && b.startAt > now).sort((a, b) => a.startAt - b.startAt);
    if (asks.length) put('asks', asks[0].startAt - now < DAY ? 85 : 60, 'reservations', { n: asks.length, first: asks[0] });
    /* a table is late after a quarter of an hour, and only where arrivals are marked at all */
    const late = F.arrive ? B.filter((b) => b.status === 'confirmed' && now - b.startAt > 15 * MIN && b.endAt > now && now - b.startAt < 2 * HOUR).sort((a, b) => a.startAt - b.startAt) : [];
    if (late.length) put('late', 88, 'reservations', { n: late.length, first: late[0], who: late.map((b) => b.who) });
    /* nobody has clocked in: this shop does not use the clock, and no one is late */
    const T = F.team || [], crew = T.some((m) => m.here || m.worked > 0) ? T.filter((m) => m.start && !m.here && !(m.worked > 0) && now - m.start > 15 * MIN && now < m.end) : [];
    if (crew.length) put('crew', 90, 'equipe', { n: crew.length, first: crew[0], who: crew.map((m) => m.name) });
    /* a customer is waiting right now (kitchen.js): before everything else */
    const H = F.kitchen || [], ask = H.filter((x) => x.k === 'ask'), fire = H.filter((x) => x.k === 'cook'); if (ask.length) put('wait', 98, 'transactions', { n: ask.length, first: ask[0] }); if (fire.length) put('fire', 93, 'transactions', { n: fire.length, first: fire[0] });
    const C = F.cheques || [], due = (c) => c.dueDate || c.receptionDate || '', by = (L) => L.sort((a, b) => (due(a) < due(b) ? -1 : 1));
    const keep = by(C.filter((c) => c.direction === 'issued' && c.status === 'issued' && due(c) && due(c) >= add(F.today, -8) && due(c) <= add(F.today, 3))); if (keep.length) put('keep', 95, 'cheques', { n: keep.length, cents: sum(keep), first: keep[0], last: due(keep[keep.length - 1]) });
    const bank = by(C.filter((c) => c.direction === 'received' && c.status === 'received' && due(c) && due(c) <= add(F.today, 1))); if (bank.length) put('bank', due(bank[0]) < F.today ? 70 : 55, 'cheques', { n: bank.length, cents: sum(bank), first: bank[0] });
    /* an invoice the customer should have paid (late.js) */
    if (F.owe && F.owe.n) put('owe', 72, 'invoicing', F.owe);
    const R = (F.orders || []).filter((o) => !o.draft), slow = R.filter((o) => o.date < F.today), come = R.filter((o) => o.date === F.today);
    if (slow.length) put('slow', 75, 'stock', { n: slow.length, first: slow[0] }); if (come.length) put('truck', 45, 'stock', { n: come.length, first: come[0], who: come.map((o) => o.name) });
    if (F.wash && F.wash.late) put('wash', 80, 'wash', { n: F.wash.late }); if (F.wash && F.wash.ready) put('ready', 50, 'ready', { n: F.wash.ready });
    if (F.off && F.off.length) put('off', 40, 'menu', { n: F.off.length, who: F.off });
    /* the receipts are asked for when they are needed: from the 25th to the end of the month */
    if (F.bare && F.bare.n && +F.today.slice(8) >= 25) put('bare', 20, 'expenses', { n: F.bare.n, cents: F.bare.cents });
    return O.sort((a, b) => b.rank - a.rank);
  }

  /* ── said in the language on screen ── */
  const loc = () => ({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' })[lang()], hm = (t) => (window.KiwiHours && window.KiwiHours.wall ? new Date(+window.KiwiHours.wall(t)) : new Date(t)).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const mad = (c) => window.KiwiSkyHome.num(c / 100, c % 100 ? 2 : 0).replace(/\u202f/g, '\u00a0') + '\u00a0' + window.KiwiSkyHome.unit(), day = (d) => stuck(window.KiwiSkyHome.first(new Date(d + 'T12:00:00').toLocaleDateString(loc(), { day: 'numeric', month: 'long' }))), wday = (d) => stuck(window.KiwiSkyHome.first(new Date(d + 'T12:00:00').toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' })));
  const near = (d, today) => (d === today ? w('tdy') : d === add(today, 1) ? w('tmr') : w(d < today ? 'since' : 'the', { d: day(d) })), when = (t, F) => { const d = iso(t - 5 * HOUR), h = hm(t); return d === F.today ? w('today', { h }) : d === add(F.today, 1) ? w('tomorrow', { h }) : w('on', { d: wday(d), h }); };
  const some = (L) => (L.length < 2 ? L[0] || '' : L.length === 2 ? L.join(w('and')) : w('oth', { a: L[0], n: L.length - 1 })), heads = (n) => stuck(n > 1 ? w('p', { n }) : w('p1')), CM = () => (lang() === 'ar' ? '، ' : ', ');
  const de = (name) => (/^[aeiouàâéèêëîïôûœ]/i.test(name) ? 'd’' : 'de ');
  const SAY = {
    asks: (x, F) => [w(x.n > 1 ? 'asks' : 'asks1', x), (x.n > 1 ? (s) => w('asksF', { x: s }) : (s) => s)([x.first.who, heads(x.first.size), when(x.first.startAt, F)].filter(Boolean).join(CM())), w('asksA')],
    late: (x) => (x.n > 1 ? [w('late', x), some(x.who), w('lateAs')] : [w('late1', { who: x.first.who }), w('lateS', { p: heads(x.first.size), h: hm(x.first.startAt) }), w('lateA')]),
    crew: (x) => (x.n > 1 ? [w('crew', x), some(x.who), w('crewA')] : [w('crew1', { who: x.first.name }), w('crewS', { h: x.first.at }), w('crewA')]),
    keep: (x, F) => [w('keep', { v: mad(x.cents) }), x.n > 1 ? (x.last <= F.today ? w('keepT', { n: x.n }) : w('keepN', { n: x.n, d: x.last === add(F.today, 1) ? w('byTmr') : w('byDay', { d: day(x.last) }) })) : w('keep1', { k: w(x.first.kind === 'lcn' ? 'lcn' : 'cheque'), who: x.first.partyName, d: near(x.first.dueDate || x.first.receptionDate, F.today) }), w('keepA')],
    bank: (x, F) => [w('bank', { v: mad(x.cents) }), x.n > 1 ? w('bankN', x) : w('bank1', { of: de(x.first.partyName || x.first.drawerName), who: x.first.partyName || x.first.drawerName, d: near(x.first.dueDate || x.first.receptionDate, F.today) }), w('bankA')],
    owe: (x, F) => [w('owe', { v: mad(x.cents) }), x.n > 1 ? w('oweN', { n: x.n, d: near(x.due, F.today) }) : w(x.name ? 'owe1' : 'owe0', { of: de(x.name), who: x.name, d: near(x.due, F.today) }), w(x.n > 1 ? 'oweAs' : 'oweA')],
    slow: (x) => [w(x.n > 1 ? 'truckL' : 'truckL1', x), w('truckS', { who: x.first.name, d: day(x.first.date) }), w('truckA')],
    truck: (x) => [w(x.n > 1 ? 'truck' : 'truck1', x), some(x.who), w('truckA')],
    wash: (x) => [w(x.n > 1 ? 'wash' : 'wash1', x), w('washS'), w('washA')], ready: (x) => [w(x.n > 1 ? 'ready' : 'ready1', x), w(x.n > 1 ? 'readySs' : 'readyS'), w('readyA')],
    ...Object.fromEntries(['wait', 'fire'].map((k) => [k, (x) => [w(x.n > 1 ? k : k + '1', x), stuck(w('waitS', { where: x.first.where, m: x.first.age })), w(x.n > 1 ? 'waitAs' : 'waitA')]])),
    off: (x) => [w(x.n > 1 ? 'off' : 'off1', x), some(x.who), w('offA')], bare: (x) => [w(x.n > 1 ? 'bare' : 'bare1', x), w('bareS', { v: mad(x.cents) }), w('bareA')]
  };

  /* ── the shop's own records ── */
  const real = () => { try { return window.KiwiEnv.isReal() || window.KiwiVenue.isCustom(); } catch (_) { return true; } }, safe = (f) => { try { return f(); } catch (_) { return null; } }, shop = () => safe(() => window.KiwiVenue.getVenue()) || '';
  /* cheques live on the server: asked once, again after the page that moves them has been opened, and never by someone who may not see them */
  let C = null, asked = 0, whose = '';
  function cheques() {
    if (whose !== shop()) { C = null; asked = 0; whose = shop(); }
    if (!real()) { let L = null; dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'cheques', take: (x) => { L = x; } } })); return L; }
    if (Date.now() - asked > 30 * MIN && !document.hidden && /^(owner|manager)$/.test(String(window.__kiwiRole || 'owner'))) {
      asked = Date.now(); const slug = safe(() => window.KiwiStore.slugFor()), mine = whose;
      if (slug) fetch('/api/cheques?merchant=' + encodeURIComponent(slug), { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && Array.isArray(j.cheques) && mine === whose) { C = j.cheques; tell(); } }).catch(() => { /* not known, not said */ });
    }
    return C;
  }
  function facts() {
    const now = Date.now(), R = window.KiwiDayReport, today = R ? R.today() : iso(now - 5 * HOUR), F = { now, today }, type = document.body.dataset.venueType || 'restaurant', at = (hhmm, next) => +new Date(add(today, next ? 1 : 0) + 'T' + hhmm + ':00');
    if (type !== 'hotel') safe(() => { const L = window.KiwiReservations.get().bookings || []; F.bookings = L.map((b) => ({ status: b.status, startAt: +b.startAt, endAt: +b.endAt, size: +b.partySize || 1, who: (b.customer || {}).name || '' })); F.arrive = L.some((b) => /^(checked_in|completed)$/.test(b.status) && now - b.startAt < 14 * DAY && b.startAt < now); });
    safe(() => { const K = window.KiwiTeam, here = new Map(K.roster().map((m) => [m.id, /^on-/.test(m.status)])); F.team = K.daySnapshot(today).filter((m) => m.plannedStart && !m.dayOff).map((m) => ({ name: m.name.split(' ')[0], at: m.plannedStart, start: at(m.plannedStart, m.plannedStart < '05:00'), end: at(m.plannedEnd, m.plannedEnd <= m.plannedStart || m.plannedEnd < '05:00'), here: here.get(m.id), worked: m.workedHours })); });
    /* « again » when one comes back to this page: a payment may have been written down meanwhile */
    dispatchEvent(new CustomEvent('kiwi:late', { detail: { again: !asked, take: (x) => { F.owe = x; } } })); F.cheques = safe(cheques);
    safe(() => { const d = window.KiwiProcurement.doc(), who = new Map((d.suppliers || []).map((s) => [String(s.id), s.name])); F.orders = (d.orders || []).filter((o) => /^(sent|partial)$/.test(o.status) && /^\d{4}-\d\d-\d\d$/.test(o.expectedDate || '')).map((o) => ({ date: o.expectedDate, name: who.get(String(o.supplierId)) || o.number || '' })).sort((a, b) => (a.date < b.date ? -1 : 1)); });
    safe(() => { const v = window.KiwiVenue.getCurrentVenueData() || {}; if (![v.subtype, v.trade].includes('pressing')) return; const s = window.KiwiPressingOps.summary(); F.wash = { late: s.late, ready: s.unnotified }; });
    if (type === 'restaurant') dispatchEvent(new CustomEvent('kiwi:kitchen', { detail: { take: (L) => { F.kitchen = L; } } }));
    if (type === 'restaurant') safe(() => { F.off = window.KiwiMenuStore.items().filter((x) => x.avail === false && !x.archived).map((x) => x.name); });
    safe(() => { const L = ((window.KiwiStore.get('expenses', shop()) || {}).list || []).filter((x) => String(x.date).slice(0, 7) === today.slice(0, 7) && !x.receiptKey && !x.deleted); F.bare = { n: L.length, cents: L.reduce((n, x) => n + (+x.amountCents || 0), 0) }; });
    return F;
  }

  const shown = (p) => { const e = document.querySelector(`.sidebar :is([data-nav="${p}"],[data-action="nav-${p}"])`); return !!e && !e.hidden; }, PAGE = { cheques: ['cheques', 'expenses'], wash: ['pressing-orders', 'transactions'], ready: ['pressing-pickup', 'pressing-orders'] };
  /* a line leads somewhere or is not said: the page must be in this shop's own menu */
  function read() { const F = facts(), L = weigh(F).map((x) => { /* the invoices have no entry in the menu: late.js answers only where their page opens */ const to = x.page === 'invoicing' ? x.page : (PAGE[x.page] || [x.page]).find(shown); if (!to) return null; const [t, s, a] = SAY[x.k](x, F); return { k: x.k, i: I[ICON[x.k] || x.k], t, s, a, to, ask: x.k === 'owe' && x.n === 1 ? 'late' : x.k }; }).filter(Boolean); return L.length ? { t: w('t'), L, more: L.length - 3 === 1 ? w('more1') : w('more', { n: L.length - 3 }), less: w('less') } : null; }

  const tell = () => dispatchEvent(new Event('kiwi:due')); let was = root.dataset.sky;
  /* back on this page: what was dealt with elsewhere no longer waits */
  new MutationObserver(() => { const k = root.dataset.sky; if (k === was) return; was = k; if (k === 'home') { asked = 0; tell(); } }).observe(root, { attributes: true, attributeFilter: ['data-sky'] });
  ['kiwi-reservations-changed', 'kiwi-team-changed', 'kiwi:pressing-ops', 'kiwi:venuechange'].forEach((n) => addEventListener(n, tell)); document.addEventListener('kiwi:dashboard-owners-ready', tell, { once: true });
  setInterval(() => { if (!document.hidden && root.dataset.sky === 'home') tell(); }, MIN);
  window.KiwiSkyDue = Object.freeze({ read, weigh });
})();
