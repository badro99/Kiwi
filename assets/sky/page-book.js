/* Kiwi · Réservations, under the living sky.
 *
 * What a person opens this page for, in this order: who must I answer, who comes today, who comes next, and « I booked
 * under the name of… ». So the requests come first and are answered where they are; today is one line per table, whose only
 * button is what happens next to it; the days ahead are one line each, opened by who wants to see. A line opens in place:
 * the telephone, the note, how many times this guest has come before, the deposit, and everything rarer.
 *
 * The bookings are those of the shop's own diary (KiwiReservations). A change goes through its set(), as the shipped
 * window does; the form, the deposit and the WhatsApp message are the shipped ones, asked for the booking that is open.
 * A hotel keeps its own reading of the page (its stays): the table of the shipped page, in page-people.js.
 * tools/sky-book-browser-test.mjs */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$, T } = L.api, root = document.documentElement, S = () => window.KiwiSkyDrawing, api = () => window.KiwiReservations, calm = matchMedia('(prefers-reduced-motion: reduce)'), MIN = 6e4, HOUR = 36e5, DAY = 864e5;
  const W = {
    fr: { ask: 'À confirmer', askS: 'Ces clients attendent votre réponse', yes: 'Confirmer', no: 'Refuser', sure: 'Refuser vraiment ?', today: 'Aujourd’hui', none: 'Plus personne n’est attendu aujourd’hui', here: 'Arrivé', done: 'Terminé', gone: 'Absent', cancel: 'Annuler', sureC: 'Annuler vraiment ?', next: 'Les prochains jours', find: 'Nom ou téléphone', nobody: 'Aucune réservation à venir pour « {q} »', c: '{n} couverts', c1: '1 couvert', p: '{n} personnes', p1: '1 personne', b: '{n} réservations', b1: '1 réservation', andn: ' et {n} autres', and1: ' et 1 autre', rest: 'Voir {n} autres jours', rest1: 'Voir 1 autre jour', more: 'Voir {n} autres demandes', more1: 'Voir 1 autre demande', tmr: 'Demain',
      been: 'Déjà venu {n} fois', been1: 'Déjà venu une fois', miss: '{n} absences', miss1: '1 absence', new: 'Première réservation', tel: 'Téléphone', mail: 'E-mail', note: 'Note', from: 'Réservé', web: 'En ligne', team: 'Par l’équipe', imp: 'Importé', past: 'Ce client', edit: 'Modifier', nextAt: 'Prochaine à {h}, {who}', hour: 'Aujourd’hui, heure par heure', until: 'jusqu’à {h}', late: 'Attendu depuis {n} min', in: 'Arrivé' },
    en: { ask: 'To confirm', askS: 'These customers are waiting for your answer', yes: 'Confirm', no: 'Decline', sure: 'Really decline?', today: 'Today', none: 'Nobody else is expected today', here: 'Arrived', done: 'Finished', gone: 'No-show', cancel: 'Cancel', sureC: 'Really cancel?', next: 'The coming days', find: 'Name or phone', nobody: 'No coming booking for “{q}”', c: '{n} covers', c1: '1 cover', p: '{n} people', p1: '1 person', b: '{n} bookings', b1: '1 booking', andn: ' and {n} others', and1: ' and 1 other', rest: 'See {n} more days', rest1: 'See 1 more day', more: 'See {n} more requests', more1: 'See 1 more request', tmr: 'Tomorrow',
      been: 'Has come {n} times', been1: 'Has come once', miss: '{n} no-shows', miss1: '1 no-show', new: 'First booking', tel: 'Phone', mail: 'Email', note: 'Note', from: 'Booked', web: 'Online', team: 'By the team', imp: 'Imported', past: 'This customer', edit: 'Edit', nextAt: 'Next at {h}, {who}', hour: 'Today, hour by hour', until: 'until {h}', late: 'Expected {n} min ago', in: 'Arrived' },
    ar: { ask: 'في انتظار التأكيد', askS: 'هؤلاء الزبناء ينتظرون جوابك', yes: 'تأكيد', no: 'رفض', sure: 'تأكيد الرفض؟', today: 'اليوم', none: 'لم يعد أحد منتظرًا اليوم', here: 'وصل', done: 'انتهى', gone: 'لم يحضر', cancel: 'إلغاء', sureC: 'تأكيد الإلغاء؟', next: 'الأيام القادمة', find: 'الاسم أو الهاتف', nobody: 'لا يوجد حجز قادم باسم «{q}»', c: 'الضيوف: {n}', c1: 'ضيف واحد', p: 'الأشخاص: {n}', p1: 'شخص واحد', b: 'الحجوزات: {n}', b1: 'حجز واحد', andn: ' و{n} آخرون', and1: ' وواحد آخر', rest: 'عرض {n} أيام أخرى', rest1: 'عرض يوم آخر', more: 'عرض {n} طلبات أخرى', more1: 'عرض طلب آخر', tmr: 'غدًا',
      been: 'عدد الزيارات السابقة: {n}', been1: 'سبق أن جاء مرة واحدة', miss: 'مرات الغياب: {n}', miss1: 'غياب واحد', new: 'أول حجز', tel: 'الهاتف', mail: 'البريد', note: 'ملاحظة', from: 'طريقة الحجز', web: 'عبر الإنترنت', team: 'من طرف الفريق', imp: 'مستورد', past: 'هذا الزبون', edit: 'تعديل', nextAt: 'الحجز القادم على {h}، {who}', hour: 'اليوم ساعة بساعة', until: 'إلى {h}', late: 'منتظر منذ {n} دقيقة', in: 'وصل' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]), many = (k, n) => (n === 1 ? w(k + '1') : w(k, { n })), esc = (s) => S().esc(s), food = () => (document.body.dataset.venueType || 'restaurant') === 'restaurant', size = (b) => Math.max(1, +b.partySize || 1), people = (n) => many(food() ? 'c' : 'p', n);
  const zone = (t) => (window.KiwiHours && window.KiwiHours.wall ? new Date(+window.KiwiHours.wall(t)) : new Date(t)), hm = (t) => zone(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), num = (t) => { const d = zone(t), h = d.getHours() + d.getMinutes() / 60; return h < 5 ? h + 24 : h; }, bdi = (t) => `<bdi dir="ltr">${esc(t)}</bdi>`, up = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
  const dayOf = (t) => { const d = zone(t - 5 * HOUR); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, loc = () => ({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' })[lang()], dayName = (k, o) => new Date(k + 'T12:00:00').toLocaleDateString(loc(), o || { weekday: 'long', day: 'numeric', month: 'long' }).replace(/(\d) (?=\p{L})/gu, '$1\u00a0'), short = (k) => dayName(k, { weekday: 'short', day: 'numeric', month: 'short' });
  const plainText = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), digits = (t) => String(t || '').replace(/\D/g, '').replace(/^(00212|212|0)/, '');

  /* what is open, what is being asked twice, what is being looked for */
  const days = new Set(); let open = '', sure = '', find = '', all = false, asksAll = false; const WEEK = 7, ASKS = 5;

  /* how often this guest has come: the diary itself, by telephone, or by name when there is no number */
  function pastOf(b, B) {
    const tel = digits(b.customer.phone), who = plainText(b.customer.name), same = B.filter((x) => x.id !== b.id && x.startAt < b.startAt && (tel ? digits(x.customer.phone) === tel : who && !digits(x.customer.phone) && plainText(x.customer.name) === who)), n = same.filter((x) => x.status === 'completed' || x.status === 'checked_in').length, no = same.filter((x) => x.status === 'no_show').length;
    return n || no ? [n ? many('been', n) : '', no ? many('miss', no) : ''].filter(Boolean).join(S().CM) : same.length ? '' : w('new');
  }
  const key = (b, k) => `<button type="button" class="ns-l${k === 'confirmed' ? ' k' : ''}" data-book-set="${k}" data-id="${esc(b.id)}"><span>${w({ confirmed: 'yes', checked_in: 'here', completed: 'done', no_show: 'gone' }[k])}</span></button>`, twice = (b, no, yes) => `<button type="button" class="ns-l${sure === b.id ? ' bad' : ''}" data-book-sure="${esc(b.id)}"><span>${w(sure === b.id ? yes : no)}</span></button>`;
  /* the next thing that happens to a booking, and nothing else */
  const step = (b, now) => (b.status === 'requested' ? key(b, 'confirmed') + (open === b.id ? '' : twice(b, 'no', 'sure')) : b.status === 'checked_in' ? key(b, 'completed') : b.startAt - now < 3 * HOUR ? key(b, 'checked_in') + (now - b.startAt > 15 * MIN ? key(b, 'no_show') : '') : '');
  function line(b, X, withDay) {
    const now = X.now, svc = X.svc.get(String(b.serviceId)) || {}, res = X.res.get(String(b.resourceId)) || {}, on = open === b.id, late = b.status === 'confirmed' && now - b.startAt > 15 * MIN, s = [people(size(b)), res.name, svc.name].filter(Boolean).map(esc);
    const kept = b.deposit ? `<span class="lv-b good">${esc(depot(b))}</span>` : '', C = b.customer, facts = on ? [[w('tel'), C.phone ? `<a href="tel:${esc(C.phone.replace(/[^\d+]/g, ''))}">${bdi(C.phone)}</a>` : ''], [w('mail'), C.email ? `<a href="mailto:${esc(C.email)}">${bdi(C.email)}</a>` : ''], [w('past'), esc(pastOf(b, X.B))], [w('from'), b.source ? esc(w({ public: 'web', staff: 'team', import: 'imp' }[b.source] || 'team')) : ''], [w('note'), esc(b.note)]].filter((x) => x[1]) : [];
    return `<div class="bk${on ? ' on' : ''}" data-key="b:${esc(b.id)}"><div class="lv-row"><button type="button" class="bk-m" data-book="${esc(b.id)}" aria-expanded="${on}"><span class="pg-hour"><b>${bdi(hm(b.startAt))}</b>${withDay ? `<small>${esc(short(dayOf(b.startAt)))}</small>` : ''}</span><span class="lv-w"><b>${esc(C.name)}</b><small>${late ? `<u class="dn">${esc(w('late', { n: Math.round((now - b.startAt) / MIN) }))}</u>${S().CM}` : ''}${s.join(S().CM)}</small></span></button><span class="lv-bs">${b.status === 'checked_in' ? `<span class="lv-b good">${w('in')}</span>` : ''}${kept}</span><span class="lv-do">${step(b, now)}</span></div>`
      + (on ? `<div class="in" data-key="in"><dl>${facts.map(([l, v]) => `<div><dt>${esc(l)}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="lv-acts"><button type="button" class="ns-l" data-book-edit="${esc(b.id)}"><span>${w('edit')}</span></button>${X.acts.map((a, i) => `<button type="button" class="ns-l" data-book-act="${i}" aria-pressed="${a.on}"><span>${esc(a.t)}</span></button>`).join('')}${twice(b, b.status === 'requested' ? 'no' : 'cancel', b.status === 'requested' ? 'sure' : 'sureC')}</p></div>` : '') + '</div>';
  }
  const depot = (b) => { const r = acts().find((a) => a.id === b.id && a.said); return r ? r.said : window.KiwiNumber.number((b.deposit.amountCents || 0) / 100, 0) + ' MAD'; };

  /* the deposit and the message to a large table are the shipped page's own buttons: a line of that page is made for the
     booking that is open, if it is not among those it lists, and its buttons are read and pressed there */
  const shell = () => $('.dash-genpage [data-kr-root]'), rowOf = (id) => { const s = shell(); return s && $(`[data-kr-booking="${CSS.escape(id)}"]`, s); };
  function acts() {
    const r = open && rowOf(open); if (!r) return []; const box = r.localName === 'tr' ? [r, r.nextElementSibling && r.nextElementSibling.matches('.kr-dep-row') ? r.nextElementSibling : null] : [r];
    return box.filter(Boolean).flatMap((e) => $$('.kr-dep :is(button,a)', e)).map((o) => ({ id: open, t: T(o), o, on: o.getAttribute('aria-pressed') === 'true' }));
  }
  function lendRow(id) { const s = shell(); if (!s || !id || rowOf(id)) return; const d = document.createElement('div'); d.hidden = true; d.dataset.krBooking = id; s.append(d); requestAnimationFrame(() => requestAnimationFrame(() => { if (open === id) L.now(); })); }
  const press = (id, sel) => { const s = shell(); if (!s) return; const b = document.createElement('button'); b.type = 'button'; b.hidden = true; b.dataset[sel] = id; s.append(b); b.click(); b.remove(); };
  function set(id, status) { const doc = api().get(), base = JSON.parse(JSON.stringify(doc)), now = Date.now(); doc.bookings = doc.bookings.map((b) => (b.id === id ? { ...b, status, updatedAt: now } : b)); sure = ''; if (open === id) open = ''; api().set(doc, base); api().render(); }

  /* tonight, drawn: each table where it sits in the day */
  function evening(L0) {
    if (!L0.length) return ''; const Q = L0.map((b) => ({ n: b.customer.name, h: hm(b.startAt), a: num(b.startAt), d: Math.max(.5, (b.endAt - b.startAt) / HOUR), p: size(b) })), /* a table is at least as wide as its name: that room is kept for it, in its line and at the end of the evening */ wide = (x) => (44 + x.n.split(' ')[0].length * 9.4 + String(x.p).length * 9) / 360, lo = Math.floor(Q[0].a), hi = Math.ceil(Math.max(lo + 4, ...Q.map((x) => Math.max(x.a + x.d, lo + (x.a - lo) / (1 - wide(x)))))), Z = [], step2 = hi - lo > 9 ? 2 : 1, k = 100 / (hi - lo);
    Q.forEach((x) => { let r = Z.findIndex((e) => e <= x.a + .01); if (r < 0) r = Z.length; Z[r] = x.a + Math.max(x.d, wide(x) * (hi - lo)) + (hi - lo) * .012; x.r = r; }); if (Z.length > 9) return ''; const tip = (x) => ` data-tip="${esc([x.h, x.n, people(x.p)].join(', '))}"`;
    return `<div class="pg-side" data-says><div class="pg-eve" style="--rows:${Math.max(2, Z.length)}">${Q.map((x) => `<span class="p${x.r % 3}" data-key="${esc(x.n + x.h)}" data-grow style="inset-inline-start:${((x.a - lo) * k).toFixed(2)}%;width:${(x.d * k).toFixed(2)}%;--r:${x.r}"${tip(x)}><b>${esc(x.n.split(' ')[0])}</b><small>${x.p}</small></span>`).join('')}<div>${Array.from({ length: Math.floor((hi - lo) / step2) + 1 }, (_, i) => `<small style="inset-inline-start:${(i * step2 * k).toFixed(2)}%">${String((lo + i * step2) % 24).padStart(2, '0')}</small>`).join('')}</div></div><p class="lv-tip">${w('hour')}</p></div>`;
  }

  const stays = L.page('reservations', { leave() { days.clear(); open = sure = find = ''; all = asksAll = false; }, compose(M, a) {
    const doc = api().get(), now = Date.now(), D = api().businessDayBounds(now), O = []; if (document.body.dataset.venueType === 'hotel' || M.L.some((b) => b.k === 'empty') && !doc.bookings.length || !doc.services.length || (doc.bookings.some((b) => b.hotel))) return stays.compose(M, a);
    const B = doc.bookings, live = B.filter((b) => /^(requested|confirmed|checked_in)$/.test(b.status) && b.endAt >= D.from).sort((x, y) => x.startAt - y.startAt), day0 = live.filter((b) => b.startAt < D.to), asks = live.filter((b) => b.status === 'requested' && b.startAt > now), day = day0.filter((b) => !asks.includes(b)), next = live.filter((b) => b.startAt >= D.to), X = { now, B, svc: new Map(doc.services.map((x) => [String(x.id), x])), res: new Map(doc.resources.map((x) => [String(x.id), x])), acts: acts() };
    if (M.hero) { const n = day0.find((b) => b.startAt > now); M.hero.L[0].d = n ? w('nextAt', { h: hm(n.startAt), who: n.customer.name }) : ''; /* who asks is said by name just below */ M.hero.L.forEach((x) => { if (x.c) x.d = x.c = ''; }); O.push(a.hero(M.hero, evening(day0))); }
    M.L.filter((b) => b.k === 'notice').forEach((b) => O.push(a.sec(b)));
    if (asks.length) { const cut = !asksAll && asks.length > ASKS + 1 ? ASKS : asks.length; O.push(['asks', 'section', 'rs-sec', a.h3({ t: w('ask'), a: w('askS') }) + `<div class="lv-rows pg-books">${asks.slice(0, cut).map((b) => line(b, X, true)).join('')}</div>${cut < asks.length ? `<button type="button" class="ns-l lv-next" data-book-asks><span>${esc(many('more', asks.length - cut))}</span></button>` : ''}`]); }
    O.push(['day', 'section', 'rs-sec', a.h3({ t: w('today'), a: day.length ? [many('b', day.length), people(day.reduce((n, b) => n + size(b), 0))].join(S().CM) : up(dayName(dayOf(now))) }) + (day.length ? `<div class="lv-rows pg-books">${day.map((b) => line(b, X)).join('')}</div>` : `<p class="lv-say">${w('none')}</p>`)]);
    if (next.length) {
      const q = plainText(find.trim()), qd = digits(find), hit = q && live.filter((b) => plainText(b.customer.name).includes(q) || (qd.length > 2 && digits(b.customer.phone).includes(qd))); let html = '';
      if (hit) html = hit.length ? `<div class="lv-rows pg-books">${hit.slice(0, 40).map((b) => line(b, X, true)).join('')}</div>` : `<p class="lv-say">${esc(w('nobody', { q: find.trim() }))}</p>`;
      else { const G = new Map(); next.forEach((b) => { const k = dayOf(b.startAt); if (!G.has(k)) G.set(k, []); G.get(k).push(b); }); const K = [...G.keys()], cut = !all && K.length > WEEK + 1 ? WEEK : K.length, tmr = dayOf(D.to + 12 * HOUR);
        html = K.slice(0, cut).map((k) => { const R = G.get(k), on = days.has(k), N = R.map((b) => b.customer.name); return `<div class="pg-day${on ? ' on' : ''}" data-key="d:${k}"><button type="button" data-book-day="${k}" aria-expanded="${on}"><span class="lv-w"><b>${esc(k === tmr ? w('tmr') : up(dayName(k)))}</b><small>${N.slice(0, 2).map((x) => `<bdi>${esc(x)}</bdi>`).join(S().CM)}${N.length > 3 ? w('andn', { n: N.length - 2 }) : N.length > 2 ? w('and1') : ''}</small></span><span class="lv-n"><b>${esc(people(R.reduce((n, b) => n + size(b), 0)))}</b><small>${esc(many('b', R.length))}</small></span>${S().ic('down')}</button>${on ? `<div class="in" data-key="in"><div class="lv-rows pg-books">${R.map((b) => line(b, X)).join('')}</div></div>` : ''}</div>`; }).join('') + (cut < K.length ? `<button type="button" class="ns-l lv-next" data-book-all><span>${esc(many('rest', K.length - cut))}</span></button>` : ''); }
      O.push(['next', 'section', 'rs-sec', a.h3({ t: w('next') }, `<label class="op-find lv-find">${S().ic('find')}<input type="text" enterkeyhint="search" autocomplete="off" spellcheck="false" data-book-find value="${esc(find)}" placeholder="${w('find')}" aria-label="${w('find')}"></label>`) + html]);
    }
    return O;
  } });

  /* what follows a line that opens, closes or leaves slides by exactly what changes */
  const move = (row, f) => (row && S().unfold ? S().unfold(row, f) : f());
  document.addEventListener('click', (e) => {
    const own = e.target.closest && e.target.closest('.sk-own[data-own="reservations"]'); if (!own) return; const at = (k) => e.target.closest(`[data-book${k}]`); let b;
    if ((b = at('-set'))) { const row = b.closest('.bk'), id = b.dataset.id, st = b.dataset.bookSet; return move(row, () => { set(id, st); L.now(); }); }
    if ((b = at('-sure'))) { const id = b.dataset.bookSure; if (sure === id) return move(b.closest('.bk'), () => { set(id, 'cancelled'); L.now(); }); sure = id; L.now(); setTimeout(() => { if (sure === id) { sure = ''; L.now(); } }, 4000); return; }
    if ((b = at('-edit'))) return press(b.dataset.bookEdit, 'krEdit'); if ((b = at('-act'))) { const x = acts()[+b.dataset.bookAct]; if (x) x.o.click(); return; }
    if (at('-asks')) { asksAll = true; return L.now(); } if (at('-all')) { all = true; return L.now(); }
    if ((b = at('-day'))) { const k = b.dataset.bookDay; return move(b.parentElement, () => { if (days.has(k)) days.delete(k); else days.add(k); L.now(); }); }
    if ((b = at(''))) { const id = b.dataset.book, was = open && open !== id; move(b.closest('.bk'), () => { open = open === id ? '' : id; sure = ''; L.now(); }); if (open && !was) lendRow(open); else if (open) lendRow(open); }
  });
  document.addEventListener('input', (e) => { if (!e.target.matches || !e.target.matches('[data-book-find]')) return; find = e.target.value; L.now(); });
})();
