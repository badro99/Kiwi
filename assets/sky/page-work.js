/* Kiwi · the pages each trade keeps for its own work, under the living sky (assets/trade-workspaces.js):
 * prescriptions, batches, appointments, memberships, colour formulas…
 *
 *   work that moves   → a board: the card glides to its next step
 *   appointments      → an agenda, day after day
 *   what one keeps    → cards
 *   nothing yet       → what the page is for, the way a record goes, what it holds
 *
 * It computes no figure of money: amounts are the page's own, dates and states the record's own. Every
 * button presses the page's button. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return;
  const { $, $$, T, at, act } = L.api, root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)'), Dr = () => window.KiwiSkyDrawing, TW = () => window.KiwiTradeWorkspaces, SC = () => window.KiwiTradeSchema;
  const W = {
    fr: { open: 'Fiches en cours', kept: 'Fiches actives', watch: 'À surveiller', draft: '{n} brouillon', drafts: '{n} brouillons', arch: '{n} archivée', archs: '{n} archivées', late: 'En retard', lateN: '{n} en retard', expN: '{n} dépassée', expNs: '{n} dépassées', soonN: '{n} à échéance proche', lowN: '{n} sous le seuil', failN: '{n} non conforme', failNs: '{n} non conformes', oweN: '{n} à régler', today: 'Aujourd’hui', tom: 'Demain', yest: 'Hier', find: 'Chercher dans les fiches', rest: 'Afficher la suite ({n})', none: 'Aucune fiche ne correspond', to: 'Passer à : {s}', keeps: 'Chaque fiche retient', off: 'Inactif', of: 'sur {v}', paid: 'Soldé', del: 'Supprimer', full: 'Complet', past: 'Jours passés', nodate: 'Sans date', all: 'Toutes', shelve: 'Archiver', use: 'Activer' },
    en: { open: 'Open records', kept: 'Active records', watch: 'Needs attention', draft: '{n} draft', drafts: '{n} drafts', arch: '{n} archived', archs: '{n} archived', late: 'Late', lateN: '{n} late', expN: '{n} past its date', expNs: '{n} past their date', soonN: '{n} due soon', lowN: '{n} below threshold', failN: '{n} failed', failNs: '{n} failed', oweN: '{n} to settle', today: 'Today', tom: 'Tomorrow', yest: 'Yesterday', find: 'Search the records', rest: 'Show the rest ({n})', none: 'No record matches', to: 'Move to: {s}', keeps: 'Each record keeps', off: 'Inactive', of: 'of {v}', paid: 'Settled', del: 'Delete', full: 'Full', past: 'Past days', nodate: 'No date', all: 'All', shelve: 'Archive', use: 'Activate' },
    ar: { open: 'ملفات قيد المتابعة', kept: 'ملفات نشطة', watch: 'تحتاج متابعة', draft: 'مسودات: {n}', drafts: 'مسودات: {n}', arch: 'مؤرشفة: {n}', archs: 'مؤرشفة: {n}', late: 'متأخر', lateN: 'متأخرة: {n}', expN: 'منتهية: {n}', expNs: 'منتهية: {n}', soonN: 'تنتهي قريباً: {n}', lowN: 'تحت الحد: {n}', failN: 'غير مطابقة: {n}', failNs: 'غير مطابقة: {n}', oweN: 'للتسديد: {n}', today: 'اليوم', tom: 'غداً', yest: 'أمس', find: 'ابحث في الملفات', rest: 'عرض الباقي ({n})', none: 'لا يوجد ملف مطابق', to: 'الانتقال إلى: {s}', keeps: 'يحفظ كل ملف', off: 'غير نشط', of: 'من {v}', paid: 'مؤدى', del: 'حذف', full: 'مكتمل', past: 'أيام سابقة', nodate: 'بدون موعد', all: 'الكل', shelve: 'أرشفة', use: 'تفعيل' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => (o ? W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]) : W[lang()][k]), pick = (o) => (o ? o[lang()] || o.fr || '' : ''), many = (k, n) => w(n > 1 ? k + 's' : k, { n });
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), say = (t) => Dr().say(t), fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe');
  const MI = (n) => `<i class="lv-mi" style="--m:url(${new URL(`assets/icons/material/${n}.svg`, document.baseURI).href})"></i>`;

  /* what the hand chose on this page: a word, only what needs attention, a list opened to its end */
  const st = { nav: '', q: '', watch: false, all: new Set() }, CAP = 20;

  /* ── a date as one says it ── */
  const loc = () => ({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[lang()]), noon = (k) => new Date(k + 'T12:00:00'), today = () => SC().dateKey(Date.now()), apart = (k) => Math.round((noon(k) - noon(today())) / 864e5);
  const dayName = (k) => { const n = apart(k); return n === 0 ? w('today') : n === 1 ? w('tom') : n === -1 ? w('yest') : ''; }, date = (k, o) => window.KiwiSkyHome.first(noon(k).toLocaleDateString(loc(), { ...(o || { day: 'numeric', month: 'short' }), ...(k.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) }));
  const long = (k) => { const t = date(k, { weekday: 'long', day: 'numeric', month: 'long' }); return t[0].toUpperCase() + t.slice(1); };
  const when = (v) => { const k = String(v || '').slice(0, 10), h = String(v || '').slice(11, 16); return /^\d{4}-\d\d-\d\d$/.test(k) ? [dayName(k) || date(k), h].filter(Boolean).join(', ') : ''; };

  /* ── one record: its name, who it is about, when, how much, how far ── */
  const UNIT = /^(.+?)\s*\((min|minutes|jours|days|دقائق|دقيقة|د|أيام|%)\)$/i, bare = (t) => t.replace(/\s*\([^)]*\)\s*$/, ''), cash = (n) => window.KiwiSkyHome.num(n) + ' MAD', /* a rate, a weight or a duration is not an amount: 85,5 % stays 85,5 % */ num = (n) => window.KiwiSkyHome.num(n, (String(Math.round(n * 100) / 100).split('.')[1] || '').length);
  const with1 = (n, u) => (u === '%' ? num(n) + (lang() === 'en' ? '%' : '\u00a0%') : /^(min|د)/i.test(u) ? `${num(n)} ${lang() === 'ar' ? 'دقيقة' : 'min'}` : `${num(n)} ${lang() === 'ar' ? (n > 2 && n < 11 ? 'أيام' : 'يوماً') : lang() === 'en' ? (n === 1 ? 'day' : 'days') : n > 1 ? 'jours' : 'jour'}`);
  function read(sc, all, r, tr) {
    const x = SC().derived(sc, r), v = x.values, d = x.derived || {}, F = Object.fromEntries(sc.fields.map((f) => [f.id, f])), cell = {}, calc = Object.keys(sc.calc || {})[0], known = new Set(sc.fields.map((f) => pick(f.label)));
    $$('td[data-l]', tr).forEach((c) => { cell[c.dataset.l] = T(c); }); const text = (id) => (F[id] ? cell[pick(F[id].label)] || '' : cell[Object.keys(cell).find((l) => !known.has(l) && Object.keys(cell).indexOf(l) > 1)] || '');
    const o = { id: r.id, t: r.title || v.title, s: +r.status || 0, who: [], nums: [], tags: [], when: null, sum: null, bar: null, alert: !!d.alert, d, at: '', note: r.note || '' }, due = sc.deadline || sc.expiry, owes = !!calc && /balance$/i.test(calc), [whole, part] = sc.calc && calc ? sc.calc[calc] : F.plannedQty && F.actualQty ? ['plannedQty', 'actualQty'] : [], slot = F.startAt && F.endAt;
    for (const id of sc.card || []) {
      const f = F[id], y = v[id], t = text(id); if (y === '' || y == null || y === false || !t || slot && (id === 'startAt' || id === 'endAt') || owes && (id === whole || id === part)) continue; const type = f ? f.type : 'calc'; /* a number nobody filled in is not a zero */ if (type === 'number' && !+y && !f.required) continue; const l = f ? pick(f.label) : Object.keys(cell).find((q) => cell[q] === t && !known.has(q)) || '';
      if (id === 'active') { if (y === 'no') o.tags.push({ t: w('off') }); continue; }
      if (type === 'date' || type === 'datetime-local') { if (id === due || !due && !o.when) { o.when = { l, v: when(y), bad: !!(d.late || d.expired) }; o.at = String(y); } else o.nums.push({ l, v: when(y) }); continue; }
      if (type === 'checkbox') { o.tags.push({ t: bare(l) }); continue; }
      if (type === 'money' || type === 'calc' && /balance$/i.test(id)) { if (!o.sum) o.sum = { v: cash(+y), of: type === 'money' && /\s/.test(l) ? l : '' }; else o.nums.push({ l, v: say(cash(+y)), h: true }); continue; }
      if (type === 'number' || type === 'calc') { const u = UNIT.exec(l); o.nums.push(u ? { l: u[1], v: with1(+y, u[2]) } : { l: bare(l), v: Number.isFinite(+y) ? num(+y) : t }); continue; }
      if (type === 'tel') { o.tel = t; continue; }
      /* « 1 » says nothing: chair 1 does */ if (f && f.type !== 'select' && !/\p{L}/u.test(t)) { o.nums.push({ l: bare(l), v: t }); continue; }
      o.who.push(t);
    }
    /* so much out of so much: what is settled, the seats taken, the sessions used, the loaves out of the oven */
    const a = +v[whole] || 0, b = +v[part] || 0; if (a > 0 && b > 0) o.bar = Math.min(1, b / a);
    if (owes && a > 0 && o.sum) { if (+v[calc] > 0) { if (b > 0) o.sum.of = w('of', { v: cash(a) }); } else { o.sum = { v: cash(a), of: w('paid') }; } } else if (o.sum && owes) o.sum = null;
    if (calc === 'spotsLeft' && a > 0) { o.nums = [{ l: '', v: b >= a ? w('full') : `${b} / ${a}` }]; o.full = b >= a; }
    if (d.late) o.tags.push({ t: w('late'), c: 'bad' }); $$('.kpg-badge', tr).slice(d.late ? 2 : 1).forEach((q) => o.tags.push({ t: T(q), c: /\bbad\b/.test(q.className) ? 'bad' : 'warn' }));
    const nx = $('[data-tw-next]', tr), ed = $('[data-tw-edit]', tr), de = $('[data-tw-delete]', tr); if (nx) o.go = { i: at(nx), t: pick(sc.stages[o.s + 1]) }; if (ed) { o.i = at(ed); o.il = `${T(ed)} ${o.t}`; } if (de) o.x = at(de); if (v.startAt && v.endAt) { o.at = String(v.startAt); o.z = String(v.endAt); } o.f = fold([o.t, ...o.who, o.tel, o.note, ...o.tags.map((q) => q.t)].join(' ')); return o;
  }
  const shape = (sc) => (/^(catalog|active)$/.test(sc.stageKey) ? 'keep' : sc.fields.some((f) => f.id === 'startAt') && sc.fields.some((f) => f.id === 'endAt') ? 'agenda' : 'board');

  L.kind('[data-tw-page]', (e, a) => {
    const nav = e.dataset.twPage, cfg = TW() && TW().config(nav), sc = cfg && SC().get(cfg.trade, nav); if (!sc) return undefined; if (st.nav !== nav) Object.assign(st, { nav, q: '', watch: false, all: new Set() }); const kind = shape(sc), zero = $(':scope>.kx-empty', e);
    if (zero) { const S = pick(cfg.subtitle).replace(/([.؟!])\s+/g, '$1\u0000').split('\u0000'); return { k: 'first', quiet: true, t: S[0].replace(/\.$/, ''), s: S.slice(1).join(' '), hint: T($('p', zero)), a: act($('button', zero)), path: kind === 'keep' ? [] : sc.stages.map(pick), F: sc.fields.filter((f) => f.id !== 'note' && f.id !== 'active').slice(0, 7).map((f) => bare(pick(f.label))) }; }
    const all = TW().read().records, by = Object.fromEntries(TW().rows(nav).map((r) => [r.id, r])), R = $$('tr[data-tw-id]', e).map((tr) => by[tr.dataset.twId] && read(sc, all, by[tr.dataset.twId], tr)).filter(Boolean), G = a.figs($('.kx-kpi-strip', e)).L, last = sc.stages.length - 1, n = (f) => R.filter(f).length, out = [], till = $('.tw-till', e);
    const why = [['lateN', n((r) => r.d.late)], ['expN', n((r) => r.d.expired)], ['soonN', n((r) => r.d.expiring)], ['lowN', n((r) => r.d.belowThreshold)], ['failN', n((r) => r.d.failed)], ['oweN', n((r) => Object.keys(r.d).some((k) => /balance$/i.test(k) && r.d[k] > 0))]].filter((x) => x[1]).map(([k, x]) => (W[lang()][k + 's'] ? many(k, x) : w(k, { n: x }))).join(Dr().CM);
    const live = kind === 'keep' ? n((r) => (sc.stageKey === 'active' ? r.s === 0 : r.s === 1)) : 0, dr = kind === 'keep' && sc.stageKey === 'catalog' ? n((r) => r.s === 0) : 0, ar = kind === 'keep' ? n((r) => r.s === last) : 0;
    const F = kind === 'keep' ? [{ l: w('kept'), v: String(live), u: '', d: [dr ? many('draft', dr) : '', ar ? many('arch', ar) : ''].filter(Boolean).join(Dr().CM), c: '' }] : [{ ...G[0], l: w('open') }]; const al = G[1]; if (al && /[1-9]/.test(al.v)) F.push({ ...al, l: w('watch'), d: why, c: '' }); /* what is owed is this page's own; the day's sales are on the home page */ if (G[2] && !G[2].d) { const z = +G[2].v.replace(/[\s\u00a0\u202f.]/g, '').replace(',', '.'); F.push(Number.isFinite(z) ? { ...G[2], v: num(z) } : G[2]); }
    out.push({ k: 'tally', quiet: true, L: F }); const alerts = n((r) => r.alert); if (!alerts) st.watch = false; if (R.length > 8 || alerts && R.length > alerts) out.push({ k: 'sieve', find: R.length > 8, n: alerts, all: R.length });
    if (till) out.push(...a.blocks([till])); const q = fold(st.q.trim()), V = R.filter((r) => (!st.watch || r.alert) && (!q || q.split(/\s+/).every((z) => r.f.includes(z))));
    if (R.length) out.push(!V.length ? { k: 'miss' } : { k: kind, S: sc.stages.map(pick), L: V, last, people: cfg.kind === 'people' }); return out;
  }, { tally: (b) => Dr().D.figs(b), first, sieve, board, agenda, keep, miss: () => `<p class="lv-say">${esc(w('none'))}</p>` });

  /* ── drawings ── */
  function first(b) {
    return `<div class="wk-first"><div class="lv-nil"><h3>${say(b.t)}</h3>${[b.s, b.hint].filter(Boolean).map((t) => `<p>${say(t)}</p>`).join('')}<div class="lv-acts">${Dr().D.act({ ...b.a, k: true }).replace('class="', 'class="b ')}</div></div><button type="button" class="wk-sheet" data-i="${b.a.i}" aria-label="${esc(b.a.t)}">${b.path.length ? `<span class="wk-path">${b.path.map((s, i) => `<span${i ? '' : ' class="on"'}><i data-grow></i><small>${esc(s)}</small></span>`).join('')}</span>` : ''}<span class="wk-says">${esc(w('keeps'))}</span>${b.F.map((l, i) => `<span class="wk-line"><b>${esc(l)}</b><i style="--w:${[.52, .74, .4, .63, .86, .47, .58][i]}" data-grow></i></span>`).join('')}</button></div>`;
  }
  function sieve(b) { return `<div class="lv-tools">${b.find ? `<label class="op-find lv-find">${MI('search')}<input type="text" enterkeyhint="search" autocomplete="off" spellcheck="false" data-wk-q value="${esc(st.q)}" placeholder="${esc(w('find'))}" aria-label="${esc(w('find'))}"></label>` : ''}${b.n && b.n < b.all ? `<div class="sk-mode op-per lv-tr" data-lens-demo role="group"><button type="button" data-lens-item data-wk="all" class="${st.watch ? '' : 'on'}" aria-pressed="${!st.watch}">${esc(w('all'))}<b>${b.all}</b></button><button type="button" data-lens-item data-wk="watch" class="${st.watch ? 'on' : ''}" aria-pressed="${st.watch}">${esc(w('watch'))}<b>${b.n}</b></button></div>` : ''}</div>`; }
  const tags = (r) => (r.tags.length ? `<p class="wk-tags">${r.tags.map((t) => `<span class="lv-b ${t.c || ''}">${say(t.t)}</span>`).join('')}</p>` : ''), sum = (r) => (r.sum ? `<strong>${Dr().money(r.sum.v)}${r.sum.of ? `<small>${say(r.sum.of)}</small>` : ''}</strong>` : ''), fig = (t) => `<bdi>${esc(t)}</bdi>`;
  const nums = (r) => (r.nums.length ? `<p class="wk-nums">${r.nums.map((x) => `<span>${x.l ? `<small>${esc(x.l)}</small>` : ''}${x.h ? x.v : fig(x.v)}</span>`).join('')}</p>` : ''), bar = (r) => (r.bar == null ? '' : `<i class="lv-bar"><i style="--p:${r.bar.toFixed(4)}"></i></i>`), who = (r) => (r.who.length || r.tel ? `<p>${[...r.who.map(say), r.tel ? `<bdi class="wk-tel" dir="ltr">${esc(r.tel)}</bdi>` : ''].filter(Boolean).join(Dr().CM)}</p>` : '');
  const go = (r) => (r.go ? `<button type="button" class="wk-go" data-i="${r.go.i}" aria-label="${esc(w('to', { s: r.go.t }))}"><span>${esc(r.go.t)}</span>${MI('chevron_right')}</button>` : ''), del = (r) => (r.x ? `<button type="button" class="wk-x" data-i="${r.x}" aria-label="${esc(`${w('del')} ${r.t}`)}">${MI('delete')}</button>` : ''), door = (r) => (r.i ? ` data-i="${r.i}" role="button" tabindex="0" aria-label="${esc(r.il)}"` : '');
  const rest = (k, n) => (n > 0 ? `<button type="button" class="ns-l" data-wk="more:${esc(k)}"><span>${esc(w('rest', { n }))}</span></button>` : ''), cut = (k, A, n = CAP) => (st.all.has(k) ? A : A.slice(0, n));
  const card = (r, done) => `<article class="wk-c${done ? ' z' : ''}" data-key="${esc(r.id)}"${door(r)}><header><h4>${say(r.t)}</h4>${sum(r)}</header>${who(r)}${done ? '' : `${r.when && r.when.v ? `<p class="wk-when${r.when.bad ? ' dn' : ''}"><small>${esc(r.when.l)}</small>${fig(r.when.v)}</p>` : ''}${nums(r)}${bar(r)}${tags(r)}<footer data-stop>${go(r)}${del(r)}</footer>`}</article>`;
  /* the next one to be ready is the first of its column; the last to be done, the first of the last one */
  function board(b) {
    const C = b.S.map((s, i) => ({ s, L: b.L.filter((r) => Math.min(b.last, r.s) === i) })); C.forEach((c, i) => { if (i < b.last) c.L.sort((x, y) => (x.at || '9').localeCompare(y.at || '9')); });
    return `<div class="wk-board" style="--n:${C.length}">${C.map((c, i) => { const k = 'c' + i, V = cut(k, c.L, i === b.last ? 6 : CAP); return `<section class="wk-col${c.L.length ? '' : ' z'}" data-key="${k}" aria-label="${esc(c.s)}"><header><h3>${esc(c.s)}</h3><b data-roll="${c.L.length}"></b></header>${V.map((r) => card(r, i === b.last)).join('')}${rest(k, c.L.length - V.length)}</section>`; }).join('')}</div>`;
  }
  const lasts = (r) => { const m = Math.round((new Date(r.z) - new Date(r.at)) / 6e4); return r.z.slice(0, 10) === r.at.slice(0, 10) || m > 0 && m < 1440 ? r.z.slice(11, 16) : when(r.z); };
  function agenda(b) {
    const D = {}; b.L.forEach((r) => { const k = r.at.slice(0, 10); (D[k] || (D[k] = [])).push(r); }); const K = Object.keys(D).sort(), next = K.filter((k) => !k || apart(k) >= 0), was = K.filter((k) => k && apart(k) < 0).reverse(), now = SC().wallNow(Date.now()).slice(0, 16);
    const day = (k) => `<section class="wk-day" data-key="d${k}"><header class="ns-h"><div><h3>${esc(k ? dayName(k) || long(k) : w('nodate'))}</h3>${k && dayName(k) ? `<p>${esc(long(k))}</p>` : ''}</div></header>${D[k].sort((x, y) => x.at.localeCompare(y.at)).map((r) => { const on = r.s < b.last && r.at.slice(0, 16) <= now && r.z.slice(0, 16) > now; return `<div class="wk-slot${on ? ' on' : ''}${r.s >= b.last ? ' z' : ''}" data-key="${esc(r.id)}"><time><b>${fig(r.at.slice(11, 16) || ' ')}</b><small>${fig(lasts(r))}</small></time><article class="wk-c"${door(r)}><div><h4>${say(r.who.length && /\d/.test(r.t) ? r.who[0] : r.t)}</h4><p>${[...(r.who.length && /\d/.test(r.t) ? [...r.who.slice(1), r.t] : r.who)].map(say).join(Dr().CM)}</p></div>${r.nums.length || r.bar != null ? `<div class="m">${nums(r)}${bar(r)}</div>` : ''}${tags({ tags: [{ t: b.S[Math.min(b.last, r.s)] }, ...r.tags] })}${sum(r)}<footer data-stop>${go(r)}${del(r)}</footer></article></div>`; }).join('')}</section>`;
    return next.map(day).join('') + (was.length ? (st.all.has('was') || !next.length ? was.map(day).join('') : `<button type="button" class="ns-l wk-was" data-wk="more:was"><span>${esc(w('past'))}</span><small>${was.reduce((n, k) => n + D[k].length, 0)}</small></button>`) : '');
  }
  const ini = (t) => t.split(/[\s'’-]+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  const lone = (r) => r.nums.length === 1 && !r.who.length && !r.tel;
  function keep(b) {
    const V = b.L.filter((r) => r.s < b.last), Z = b.L.filter((r) => r.s >= b.last), one = (r) => `<article class="wk-k${r.s >= b.last ? ' z' : ''}" data-key="${esc(r.id)}"${door(r)}><header>${r.sum ? sum(r) : b.people ? `<span class="lv-av" style="--t:30">${esc(ini(r.t))}</span>` : lone(r) ? `<strong>${r.nums[0].h ? r.nums[0].v : fig(r.nums[0].v)}</strong>` : `<h4>${say(r.t)}</h4>`}<span data-stop>${r.go ? `<button type="button" class="wk-x" data-list="${esc(JSON.stringify([[w(r.s + 1 >= b.last ? 'shelve' : 'use'), r.go.i, 0], [w('del'), r.x, r.x ? 0 : 1]]))}" aria-haspopup="menu" aria-label="${esc(r.t)}">${MI('more_horiz')}</button>` : del(r)}</span></header>${r.sum || b.people || lone(r) ? `<h4>${say(r.t)}</h4>` : ''}${who(r)}${nums({ nums: [...(lone(r) && !r.sum && !b.people ? [] : r.nums), ...(r.when && r.when.v ? [r.when] : [])] })}${tags(b.last === 2 && r.s === 0 ? { tags: [{ t: b.S[0], c: 'warn' }, ...r.tags] } : r)}</article>`;
    const A = cut('k', V, 60), B = cut('z', Z, 0); return `<div class="wk-keep">${A.map(one).join('')}</div>${rest('k', V.length - A.length)}${!Z.length ? '' : B.length ? `<header class="ns-h wk-arch"><div><h3>${esc(b.S[b.last])}</h3></div></header><div class="wk-keep">${B.map(one).join('')}</div>` : `<button type="button" class="ns-l wk-was" data-wk="more:z"><span>${esc(b.S[b.last])}</span><small>${Z.length}</small></button>`}`;
  }

  /* ── the hand ── */
  let fly = null;
  addEventListener('click', (e) => {
    const m = e.target.closest && e.target.closest('.lv [data-wk]'); if (m) { const [k, v] = m.dataset.wk.split(':'); if (k === 'more') st.all.add(v); else st.watch = k === 'watch'; L.refresh(); return; }
    const g = e.target.closest && e.target.closest('.wk-go'); if (!g) return; const c = g.closest('[data-key]'), B = g.closest('.wk-board'); fly = { id: c.dataset.key, key: document.activeElement === g, at: B && !calm.matches ? new Map($$('.wk-c', B).slice(0, 90).map((x) => [x.dataset.key, x.getBoundingClientRect()])) : null, end: performance.now() + 1500 };
  }, true);
  addEventListener('input', (e) => { if (e.target.matches && e.target.matches('[data-wk-q]')) { st.q = e.target.value; st.all.clear(); L.refresh(); } });
  /* the card goes from where it was to where it is: the others make room */
  addEventListener('kw:drawn', () => {
    if (!fly) return; const f = fly; fly = null; if (performance.now() > f.end) return; const B = $('.sk-own[data-own] .wk-board'); if (f.key) { const c = $(`.sk-own[data-own] .lv [data-key="${CSS.escape(f.id)}"]`), b = c && ($('.wk-go', c) || c); if (b) b.focus({ preventScroll: true }); } if (!B || !f.at) return;
    $$('.wk-c', B).forEach((c) => { const o = f.at.get(c.dataset.key); if (!o) return; const r = c.getBoundingClientRect(), x = o.left - r.left, y = o.top - r.top; if (Math.abs(x) < 1 && Math.abs(y) < 1) return; const me = c.dataset.key === f.id; if (me) c.classList.add('fly'); c.animate(me ? [{ transform: `translate(${x}px,${y}px)` }, { transform: `translate(${x * .5}px,${y * .5}px) scale(1.035)`, offset: .42 }, { transform: 'none' }] : [{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: me ? 640 : 480, easing: me ? 'cubic-bezier(.3,.18,.1,1)' : 'cubic-bezier(.16,1,.3,1)' }).onfinish = () => c.classList.remove('fly'); });
  });
})();
