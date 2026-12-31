/* Kiwi · the pages about people, under the living sky: Clients, Équipe, Planning, Réservations.
 * live.js reads today's page; this file says how each person is drawn. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$, T, one, at, act, badge } = L.api, root = document.documentElement, esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const W = {
    fr: { size: 'Plus un client a dépensé, plus son cercle est grand', on: 'En service maintenant', add: 'Ajouter un horaire', off: 'Repos', day: 'Aujourd’hui, heure par heure', p: '{n} personnes', done: 'Planning publié', fest: '{n} personnes travaillent le {d}, {h}. Vérifiez la compensation.' },
    en: { size: 'The more a customer has spent, the bigger the circle', on: 'On shift now', add: 'Add a shift', off: 'Day off', day: 'Today, hour by hour', p: '{n} people', done: 'Schedule published', fest: '{n} people work on {d}, {h}. Check their compensation.' },
    ar: { size: 'كلما أنفق الزبون أكثر كبرت دائرته', on: 'في الخدمة الآن', add: 'إضافة دوام', off: 'راحة', day: 'اليوم ساعة بساعة', p: '{n} أشخاص', done: 'تم نشر الجدول', fest: '{n} أشخاص يعملون يوم {d}، {h}. راجع التعويض.' }
  }, w = (k, n) => (W[root.lang] || W.fr)[k].replace('{n}', n);
  const num = (t) => window.KiwiSkyDrawing.count(t), D = () => window.KiwiSkyDrawing.D, first = (n) => n.split(' ')[0], tip = (...a) => ` data-tip="${esc(a.filter(Boolean).join(', '))}"`, rowsOf = (M, k) => M.L.flatMap((b) => (b.k === 'card' ? b.L : [b])).find((b) => b.k === k);
  /* a drawing of everybody, taken from a list one can search: it stays the drawing of everybody while a name is looked for */
  const all = new Map(), looked = (M, chips) => { const go = (L0) => (L0 || []).some((b) => b && typeof b === 'object' && (b.k === 'find' ? !!b.v : b.k === 'track' && !b.tabs ? chips && b.L.findIndex((x) => x.on) > 0 : go(b.L) || go(b.tools))); return go(M.bar) || go(M.L); };
  function everybody(key, some, narrowed) {
    const shop = window.KiwiSkyBooks ? window.KiwiSkyBooks.shop() : '', was = all.get(key); if (!narrowed) all.set(key, { shop, L: some }); if (!narrowed || !was || was.shop !== shop) return some;
    return was.L.map((x) => ({ ...x, i: (some.find((y) => y.n === x.n && y.av === x.av) || {}).i, out: true }));
  }
  const PLUS = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>';
  const more = (b) => (b.more ? `<button type="button" class="ns-l lv-next" data-more><span>+ ${b.more}</span></button>` : '');

  /* ── customers: circles that never touch, the largest in the middle ── */
  function pack(R, gap = .035) {
    const P = []; R.forEach((r, i) => { if (!i) { P.push({ x: 0, y: 0, r }); return; } for (let k = 0; k < 1400; k++) { const d = k * .008, a = k * 2.399963, x = Math.cos(a) * d * 1.35, y = Math.sin(a) * d * .8; if (P.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= (p.r + r + gap) ** 2)) { P.push({ x, y, r }); break; } } });
    const x0 = Math.min(...P.map((p) => p.x - p.r)), x1 = Math.max(...P.map((p) => p.x + p.r)), y0 = Math.min(...P.map((p) => p.y - p.r)), y1 = Math.max(...P.map((p) => p.y + p.r)), w0 = x1 - x0; return { L: P.map((p) => ({ x: (p.x - x0) / w0, y: (p.y - y0) / w0, r: p.r / w0 })), h: (y1 - y0) / w0 };
  }
  /* asked for from the home page or the search: one customer's card, or the list with that name already looked for */
  const find = (q) => { const i = document.querySelector('#cd-q'); if (!i) return; i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); L.now(); };
  L.kind('.cd-more', () => null, null, true); /* the drawing has its own */
  L.page('clients-directory', { ask(x) { const id = typeof x === 'string' ? x : x && x.id, card = () => id && document.querySelector(`[data-cd-id="${CSS.escape(id)}"]`); let o = card(); if (!o && x && x.q) { find(x.q); o = card(); } if (o) setTimeout(() => { const c = card(); if (c) L.press(c); }, 420); },
  /* a book nobody is in yet: nothing to sort, to look for or to count, only the way to begin */
  tune(M) { const has = (L) => L.some((b) => b.k === 'empty' || b.k === 'card' && has(b.L)); if (M.hero && has(M.L) && M.hero.L.every((x) => String(window.KiwiSkyDrawing.plain(x.v)) === '0')) { M.hero = null; M.bar = M.bar.filter((b) => b.tabs); } }, compose(M, a) {
    const O = [], t = rowsOf(M, 'table'), who = everybody('clients', t ? t.rows.filter((r) => r.cells.length > 2).map((r) => ({ n: r.cells[0].v, av: r.cells[0].av, v: (r.cells.find((c) => c.k) || {}).v || '', i: r.i })).filter((x) => num(x.v) > 0).sort((x, y) => num(y.v) - num(x.v)).slice(0, 16) : [], looked(M));
    let html = ''; if (who.length > 2) { const max = num(who[0].v), P = pack(who.map((x) => Math.max(.17, Math.sqrt(num(x.v) / max) * .5))); html = `<div class="pg-side" data-says><div class="pg-pack" style="--h:${P.h.toFixed(4)}">${P.L.map((c, i) => { const x = who[i], tag = x.i || x.out ? 'button' : 'span'; return `<${tag}${x.i ? ` type="button" data-i="${x.i}"` : x.out ? ' type="button" disabled' : ''} class="p${Math.min(i, 5)}" data-key="${esc(x.n)}" data-pop style="left:${((c.x - c.r) * 100).toFixed(2)}%;top:${((c.y - c.r) / P.h * 100).toFixed(2)}%;width:${(c.r * 200).toFixed(2)}%;--r:${(c.r * 200).toFixed(2)}" aria-label="${esc(x.n + ', ' + x.v)}"${tip(x.n, a.plain(x.v))}><b>${esc(x.av || first(x.n).slice(0, 2))}</b></${tag}>`; }).join('')}</div><p class="lv-tip">${w('size')}</p></div>`; }
    if (M.hero) O.push(a.hero(M.hero, html)); M.L.forEach((b) => O.push(a.sec(b))); return O;
  } });

  /* ── the team: a card each ── */
  L.kind('table.kt-table', (e, a) => {
    const R = $$('tr.kt-row', e); if (!R.length) return undefined;
    return { k: 'team', L: R.slice(0, a.lim).map((r) => { const o = $('.kt-member-open', r), key = o && o.dataset.action, live = $('.kt-member-live', r); return { av: one('.kt-av', r), n: one('.kt-member-name', r), z: one('[data-kt-lastday]', r), m: one('.kt-member-sub', r), r: one('.kt-c-fn', r) || one('.kt-member-role', r), on: !!live && live.classList.contains('good'), l: T(live), d: one('.kt-c-dept', r), c: one('.kt-c-contract', r), g: $$('.kt-c-lang .kpg-badge', r).map(T), i: o ? at(o) : undefined, acts: $$('.kt-actions button', r).filter((b) => b.dataset.action !== key).map(act) }; }), more: Math.max(0, R.length - a.lim) };
  }, { team: (b) => `<div class="pg-team">${b.L.map((x) => `<article data-key="${esc(x.n + x.m)}" class="${x.on ? 'on' : ''}"${x.i ? ` data-i="${x.i}" role="button" tabindex="0"` : ''} aria-label="${esc([x.n, x.r, x.l].filter(Boolean).join(', '))}"><span class="pg-face">${esc(x.av)}${x.on ? '<i></i>' : ''}</span><h4>${esc(x.n)}</h4><p>${esc(x.r)}</p><small>${[x.l, x.c, x.d === x.r ? '' : x.d].filter((t) => t && !/^[·\s]+$/.test(t)).map(esc).join(window.KiwiSkyDrawing.CM)}</small>${x.z ? `<small class="z">${esc(x.z)}</small>` : ''}${x.g.length ? `<small class="g">${window.KiwiSkyDrawing.say(x.g.join(', '))}</small>` : ''}<span class="lv-do" data-stop>${x.acts.map((q) => D().act(q)).join('')}</span></article>`).join('')}</div>${more(b)}` });
  let came = 0; L.page('equipe', { leave() { came = 0; }, compose(M, a) {
    /* the service has the date of the shop's day, which turns at 5: at three in the morning it is still last night's */
    const R = window.KiwiDayReport, k = R && R.today ? R.today() : ''; if (/^\d{4}-/.test(k)) M.facts = M.facts.map((f) => f.replace(/\S+ \d{1,2} \S+ \d{4}$/, new Date(k + 'T12:00').toLocaleDateString({ en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[root.lang] || 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })));
    /* who has clocked in comes a moment after the rest: until then today's page counts the hours typed by hand, and finds nobody. Said when it is known, or when it does not come */
    const L0 = M.hero ? M.hero.L : [], i0 = L0.findIndex((x) => x.v === '0' && [x.d, x.s, x.l].some((q) => /^\s*(avec des heures saisies aujourd|with hours logged today|بساعات مسجلة اليوم)/i.test(q || ''))); if (i0 < 0 || !window.KiwiSkyBooks.real()) came = 0; else { if (!came) { came = performance.now(); setTimeout(() => L.refresh(), 12100); } if (performance.now() - came < 12e3) [L0[i0], L0[L0.length - 1]].forEach((x) => { if (x.v === '0') Object.assign(x, { v: '…', u: '' }); }); }
    const O = [], t = rowsOf(M, 'team'), on = everybody('team', t ? t.L.filter((x) => x.on && x.i) : [], looked(M, true));
    if (M.hero) O.push(a.hero(M.hero, on.length ? `<div class="pg-side" data-says><div class="pg-faces" style="--n:${Math.min(8, on.length)}">${on.slice(0, 8).map((x, i) => `<button type="button" class="p${i % 6}" data-key="${esc(x.n)}" data-pop${x.i ? ` data-i="${x.i}"` : ' disabled'} aria-label="${esc(x.n + ', ' + x.r)}"${tip(x.n, x.r)}>${esc(x.av)}</button>`).join('')}</div><p class="lv-tip">${w('on')}</p></div>` : '')); M.L.forEach((b) => O.push(a.sec(b))); return O;
  } });

  /* ── the week: a person a line, a day a column, a shift is a shape ── */
  const when = (t) => { const h = parseInt(t, 10); return h < 11 ? 'am' : h < 16 ? 'mid' : 'pm'; }, SHIFT = /(\d{1,2}[:h]\d{2})\D+(\d{1,2}[:h]\d{2})/, nil = (t) => !t || /^[·0]\s*(MAD|DH|درهم)?$/.test(t);
  /* on a phone today's page hides its week and shows a day: ours has both, from the same table */
  L.kind('.kt-weekgrid,.kt-plan-table', (box) => {
    const e = box.matches('table') ? box : $('.kt-plan-table', box); if (!e) return undefined;
    let now = -1; const H = $$('.kt-day-head', e).map((h) => ({ d: String(+T($('.d', h)) || T($('.d', h))), m: T($('.m', h)).replace('.', ''), sp: h.title, hol: h.classList.contains('is-holiday') ? one('.kt-day-special', h) || h.title.split(' · ')[0] : '', shut: h.classList.contains('is-closed') }));
    const P = $$('tbody tr', e).map((r) => ({ av: one('.kt-av', r), n: one('.n', r), r: one('.r', r), tot: one('.kt-h-total', r), pay: one('.kt-h-pay', r), C: $$('.kt-plan-cell', r).map((c, i) => { const b = $('.kt-sh', c), on = c.classList.contains('on'), t = T(b), h = SHIFT.exec(t) || SHIFT.exec(b.title || ''); if (c.classList.contains('today')) now = i; return { i: at(b), off: b.disabled || undefined, k: on ? 'on' : c.classList.contains('off') ? 'rest' : '', a: h ? h[1] : on ? t : '', z: h ? h[2] : '', next: !!$('.kt-sh-next', c) }; }) }));
    const f = $('tfoot tr', e); return { k: 'week', H, P, now, F: f ? [...f.children].filter((c) => !c.hasAttribute('colspan')).map(T) : [], heads: $$('.kt-h-totalhead', e).map(T) };
  }, { week }, true);
  L.kind('.kt-pd,.kt-plan-legend.is-off', () => null, null, true);
  let day = -1; function week(b) {
    if (day < 0 || day >= b.H.length) day = Math.max(0, b.now); const n = b.H.map((_, i) => b.P.filter((p) => p.C[i] && p.C[i].k === 'on').length), is = (i) => (i === day ? ' is' : '');
    const cell = (p, c, i) => `<button type="button" class="c ${c.k === 'on' ? 'on' + (c.a ? ' ' + when(c.a) : '') : c.k || 'nil'}${b.H[i] && b.H[i].shut ? ' shut' : ''}${is(i)}" data-i="${c.i}"${c.off ? ' disabled' : ''} aria-label="${esc([p.n, b.H[i] ? b.H[i].m + ' ' + b.H[i].d : '', c.k === 'on' ? c.a + ' ' + c.z : c.k === 'rest' ? w('off') : w('add')].join(', '))}">${c.k === 'on' ? `<b><bdi dir="ltr">${esc(c.a)}</bdi></b>${c.z ? `<small><bdi dir="ltr">${esc(c.z)}${c.next ? ' +1' : ''}</bdi></small>` : ''}` : c.k === 'rest' ? `<small>${w('off')}</small>` : PLUS}</button>`;
    return `<div class="pg-week" style="--n:${b.H.length}"><div class="h"><span></span>${b.H.map((h, i) => `<button type="button" data-pick="${i}" class="c${i === b.now ? ' now' : ''}${h.shut ? ' shut' : ''}${is(i)}"${h.sp ? ` title="${esc(h.sp)}"` : ''}><small>${esc(h.m)}</small><b>${esc(h.d)}</b>${h.hol ? `<u>${esc(h.hol)}</u>` : ''}</button>`).join('')}<span class="t">${esc(b.heads[0] || '')}</span></div>${b.P.map((p) => `<div class="r" data-key="${esc(p.n)}"><span class="who"><span class="lv-av">${esc(p.av)}</span><span class="lv-w"><b>${esc(p.n)}</b><small>${esc(p.r)}</small></span></span>${p.C.map((c, i) => cell(p, c, i)).join('')}<span class="t"><b>${esc(p.tot)}</b>${nil(p.pay) ? '' : `<small>${esc(p.pay)}</small>`}</span></div>`).join('')}<div class="r f"><span class="who">${esc(b.F[0] || '')}</span>${n.map((x, i) => `<span class="c${is(i)}">${x || ''}</span>`).join('')}<span class="t"><b>${esc(b.F[1] || '')}</b>${nil(b.F[2]) ? '' : `<small>${esc(b.F[2])}</small>`}</span></div></div>`;
  }
  /* the state of the plan is the section's title; how it works is said under the week, not before it */
  /* eight people on the same holiday are one thing to know, not eight lines */
  const FEST = [/^est planifié pendant (.+?) ; vérifiez la compensation$/, /^is scheduled on (.+?); review compensation$/, /^مجدول خلال (.+?)؛ راجع التعويض$/];
  /* « ven. 01/01 » in a sentence is said whole; its year is the one that puts it nearest to today */
  function whole(t) {
    const m = /(\d{1,2})\/(\d{1,2})/.exec(t); if (!m) return t; const n = new Date(), at = (y) => new Date(y, m[2] - 1, +m[1], 12), d = [-1, 0, 1].map((i) => at(n.getFullYear() + i)).sort((x, y) => Math.abs(x - n) - Math.abs(y - n))[0];
    return d.toLocaleDateString({ en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[root.lang] || 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/ 1 /, root.lang === 'fr' ? ' 1er ' : ' 1 ');
  }
  function festive(c) {
    const N = c.L.filter((x) => x.k === 'note'); /* « +1 Un service marqué +1 … »: its picture is said by the sentence itself, and is not « +1 autre » */ N.forEach((x) => { x.t = String(x.t).replace(/^\+1\s+(?=.{28})/, ''); }); const G = new Map(); N.forEach((x) => { const [who, day, what] = String(x.t).split(' · '), m = what && FEST.map((r) => r.exec(what)).find(Boolean); if (m) { const k = day + '|' + m[1]; G.set(k, [...(G.get(k) || []), x]); } });
    const cut = N.filter((x) => /^\+\s?\d+\s/.test(x.t)); if (![...G.values()].some((L) => L.length > 1)) return; let left = G.size === 1 && cut.length === 1 && N.indexOf(cut[0]) > N.indexOf([...G.values()][0][0]) ? +/\d+/.exec(cut[0].t)[0] : 0;
    G.forEach((L, k) => { const [d, h] = k.split('|'), n = L.length + left; if (n < 2) return; L[0].t = w('fest', n).replace('{d}', whole(d)).replace('{h}', h); const drop = new Set(L.slice(1)); if (left) drop.add(cut[0]); c.L = c.L.filter((x) => !drop.has(x)); });
  }
  /* once the schedule is out there is nothing left to do: its button stays, it no longer calls */
  L.page('payroll', { tune(M) { if (M.L.some((b) => b.L && b.L.some((x) => x.k === 'week') && (b.b || []).some((q) => q.c === 'good'))) M.acts.forEach((x) => { x.k = false; x.calm = true; }); }, compose(M, a) {
    const O = [], c = M.L.find((b) => b.k === 'card' && b.L.some((x) => x.k === 'week')); M.L.forEach((b) => { if (b.k === 'card') festive(b); }); /* « 0 règles », « 0 conflits » : nothing to say is not said */ const nil = (t) => /^0\s/.test(String(t || '')); if (M.hero) { M.hero.L.forEach((x) => { if (nil(x.d)) x.d = ''; }); /* nothing is planned: no gap and no alert can be counted, so none is said to be « 0 » */ if (M.hero.L.length > 1 && M.hero.L.every((x) => !/[1-9]/.test(window.KiwiSkyDrawing.plain(x.v)))) M.hero.L.length = 1; O.push(a.hero(M.hero)); }
    if (c) { const N = c.L.filter((x) => x.k === 'note'), wk = c.L.filter((x) => x.k === 'week'), st = N.shift(), S = st ? st.t.split(' · ') : []; c.t = S.shift() || ''; if ((c.b || []).some((q) => q.c === 'good')) { c.t = w('done'); c.b = c.b.filter((q) => q.c !== 'good'); } c.a = S.filter((t) => !nil(t)).join(', '); c.L = [...c.L.filter((x) => x.k !== 'note' && x.k !== 'week'), ...wk, ...N]; }
    M.L.forEach((b) => O.push(a.sec(b))); return O;
  } });
  /* on a phone the week is read one day at a time: the days above choose which */
  document.addEventListener('click', (e) => { const p = e.target.closest && e.target.closest('.pg-week [data-pick]'); if (!p) return; day = +p.dataset.pick; $$('.h,.r', p.closest('.pg-week')).forEach((r) => [...r.children].forEach((c, i) => c.classList.toggle('is', i === day + 1))); });

  /* ── the bookings: the hour first ── */
  L.kind('table.kr-rows', (e, a) => {
    const R = [], hs = $$('thead th', e).map(T), press = (r) => $$('button,a[href]', r).filter((b) => a.shown(b) && T(b)).map(act);
    $$('tbody tr', e).slice(0, a.lim * 2).forEach((r) => { if (r.matches('.kr-dep-row')) { const l = R[R.length - 1]; if (!l) return; l.acts.push(...press(r)); l.dep = [...new Set($$('small,p,span', r).filter((x) => !x.closest('button,a')).map(T).filter(Boolean))].join(', '); return; }
      const c = [...r.children], d = T(c[1]), t = /(\d{1,2}:\d{2})/.exec(d); R.push({ n: T(c[0]), h: t ? t[1] : d, d: t ? d.replace(t[1], '').replace(/[,\s]+$/, '') : '', s: T(c[2]).split(' · '), who: T(c[3]), b: $$('.kpg-badge', r).map(badge), w: c.slice(4).filter((x) => !$('.kpg-badge,button', x)).map((x) => [hs[c.indexOf(x)], T(x)]).filter((x) => x[1] && !/^[·—-]$/.test(x[1])), acts: press(r) }); }); return { k: 'books', L: R };
  }, { books: (b) => `<div class="lv-rows pg-books">${b.L.map((x) => `<div class="lv-row" data-key="${esc(x.n + x.h + x.d)}"><span class="pg-hour"><b><bdi dir="ltr">${esc(x.h)}</bdi></b>${x.d ? `<small>${esc(x.d)}</small>` : ''}</span><span class="lv-w"><b>${esc(x.n)}</b><small>${[...x.s, x.who, ...x.w.map((q) => q[1]), x.dep].filter(Boolean).map((t) => (/^[+\d\s]+$/.test(t) ? `<bdi dir="ltr">${esc(t)}</bdi>` : esc(t))).join(window.KiwiSkyDrawing.CM)}</small></span><span class="lv-bs">${x.b.map((q) => `<span class="lv-b ${q.c}">${esc(q.t)}</span>`).join('')}</span><span class="lv-do" data-stop>${window.KiwiSkyDrawing.AL(x.acts)}</span></div>`).join('')}</div>` });
  /* the shop's day begins at five: one in the morning comes after eleven at night */
  const H24 = (t) => { const [h, m] = t.split(':').map(Number); return (h < 5 ? h + 24 : h) + (m || 0) / 60; }, found = (S, r) => S.map((t) => r.exec(t)).find(Boolean);
  L.page('reservations', { compose(M, a) {
    const O = [], b = rowsOf(M, 'books'), S = b ? b.L.filter((x) => !x.d && /:/.test(x.h)).map((x) => { const m = found(x.s, /(\d+)\s*min/), p = found(x.s, /^(\d+)\s*(pers|people|guest|شخص|أشخاص)/); return { n: x.n, h: x.h, a: H24(x.h), d: m ? m[1] / 60 : 1, p: p ? p[1] : '' }; }).sort((x, y) => x.a - y.a) : []; let html = '';
    if (S.length) { const lo = Math.floor(S[0].a), hi = Math.max(lo + 4, Math.ceil(Math.max(...S.map((x) => x.a + x.d)))), Z = [], step = hi - lo > 9 ? 2 : 1, k = 100 / (hi - lo); S.forEach((x) => { let r = Z.findIndex((e) => e <= x.a + .01); if (r < 0) r = Z.length; Z[r] = x.a + x.d; x.r = r; });
      html = `<div class="pg-side" data-says><div class="pg-eve" style="--rows:${Math.max(2, Z.length)}">${S.map((x) => `<span class="p${x.r % 3}" data-key="${esc(x.n + x.h)}" data-grow style="inset-inline-start:${((x.a - lo) * k).toFixed(2)}%;width:${(x.d * k).toFixed(2)}%;--r:${x.r}"${tip(x.h, x.n, x.p && w('p', x.p))}><b>${esc(first(x.n))}</b>${x.p ? `<small>${x.p}</small>` : ''}</span>`).join('')}<div>${Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => `<small style="inset-inline-start:${(i * step * k).toFixed(2)}%">${String((lo + i * step) % 24).padStart(2, '0')}</small>`).join('')}</div></div><p class="lv-tip">${w('day')}</p></div>`; }
    if (M.hero) O.push(a.hero(M.hero, html)); M.L.forEach((x) => O.push(a.sec(x))); return O;
  } });
})();
