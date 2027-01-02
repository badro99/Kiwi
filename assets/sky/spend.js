/* Kiwi · Dépenses: what is pressed answers where it was pressed. A family of expenses opens in its own block, the others
 * step aside; a day of the chart, or someone who is paid, opens a small window of its purchases. Every figure is a sum of
 * the lines the page holds; the month before is read by the shop's own page (assets/expenses/index.js), to the same date. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$, T, one, icon } = L.api, root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const W = {
    fr: { up: '{p} % de plus qu’en {m}', dn: '{p} % de moins qu’en {m}', same: 'Comme en {m}', zero: 'Rien en {m} à la même date', at: '{v} à la même date', then: '{v} ce mois-là', n1: '1 dépense', n: '{n} dépenses', avg: '{v} en moyenne', who: 'À qui', last: 'Les dernières', all: 'Voir les {n} dépenses', x: 'Fermer', nil: 'Rien ce jour-là' },
    en: { up: '{p}% more than in {m}', dn: '{p}% less than in {m}', same: 'Same as in {m}', zero: 'Nothing in {m} by the same date', at: '{v} by the same date', then: '{v} that month', n1: '1 expense', n: '{n} expenses', avg: '{v} on average', who: 'Who you paid', last: 'The latest', all: 'See the {n} expenses', x: 'Close', nil: 'Nothing that day' },
    ar: { up: 'أكثر بـ{p}% من {m}', dn: 'أقل بـ{p}% من {m}', same: 'مثل {m}', zero: 'لا شيء في {m} إلى نفس التاريخ', at: '{v} إلى نفس التاريخ', then: '{v} في ذلك الشهر', n1: 'مصروف واحد', n: 'المصاريف: {n}', avg: '{v} في المتوسط', who: 'لمن دفعت', last: 'الأخيرة', all: 'عرض المصاريف ({n})', x: 'إغلاق', nil: 'لا شيء في ذلك اليوم' }
  };
  const w = (k, o) => { let t = (W[root.lang] || W.fr)[k]; Object.keys(o || {}).forEach((x) => { t = t.replace('{' + x + '}', o[x]); }); return t; };
  const S = () => window.KiwiSkyDrawing, esc = (t) => S().esc(t), tag = () => (root.lang === 'ar' ? 'ar-MA-u-nu-latn' : root.lang === 'en' ? 'en-GB' : 'fr-FR'), mad = (c) => S().comma(Math.round(c / 100).toLocaleString(tag()).replace(/\u202f/g, '\u00a0')) + '\u00a0' + (root.lang === 'ar' ? 'درهم' : 'MAD'), many = (n) => (n === 1 ? w('n1') : w('n', { n }));
  const X = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z"/></svg>', E = 'cubic-bezier(.22,1,.3,1)', LINE = 52;
  const page = () => $('.dash-genpage .xp'), own = () => $('.sk-own[data-own="expenses"]');

  /* the purchases, as the page holds them, whatever its list is filtered on: the latest first */
  const now = () => { const d = {}; dispatchEvent(new CustomEvent('kiwi:expense-month', { detail: d })); return d.month ? d : null; };
  const rows = () => { const d = now(); return d ? d.rows().map((r) => ({ ...r, day: r.day ? r.day[0].toUpperCase() + r.day.slice(1) : '' })) : []; };
  const sum = (A) => A.reduce((n, r) => n + r.cents, 0), line = (r, b, s) => `<button type="button" data-paper="${esc(r.id)}"><b>${esc(b)}</b>${s ? `<small>${esc(s)}</small>` : ''}<strong>${S().money(mad(r.cents))}</strong></button>`;

  /* ── the month before, read once, when a hand comes near ── */
  let cat = '', past = {}, seen = null;
  /* it may arrive while the block is opening: only its own two lines change */
  const tell = () => { const h = seen && $('.sk-own[data-own="expenses"] .pg-share .in:not(.bye) header'); if (!h) return; const [t, s] = against(...seen); $('p', h).innerHTML = S().say(t); $('small', h).innerHTML = S().say(s); };
  function before() {
    const d = now(); if (!d || past.k === d.month) return; past = { k: d.month, wait: true };
    d.before((R, month) => { if (past.k !== d.month) return; const last = d.month === d.today.slice(0, 7) ? +d.today.slice(8) : 31, day = (r) => +r.date.slice(8), full = last > 30 || last >= new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
      /* a month Kiwi only saw the end of is not a month to compare with */
      past = !R || !R.length || Math.min(...R.map(day)) > 7 ? { k: d.month } : { k: d.month, full, m: new Date(month + '-15T12:00:00').toLocaleDateString(tag(), { month: 'long' }), of: (c) => R.filter((r) => r.category === c && day(r) <= last).reduce((n, r) => n + r.amountCents, 0) }; tell(); });
  }
  function against(x, v, n) {
    if (past.wait) return ['\u00a0', '\u00a0']; if (!past.of) return [many(n), n > 1 ? w('avg', { v: mad(v / n) }) : ''];
    const b = past.of(x.key), o = { m: past.m }; if (!b) return [w('zero', o), many(n)]; const p = Math.round((v / b - 1) * 100); return [Math.abs(p) < 2 ? w('same', o) : w(p > 0 ? 'up' : 'dn', { ...o, p: Math.abs(p) }), w(past.full ? 'then' : 'at', { v: mad(b) })];
  }

  /* ── what a family says once it is open ── */
  function inside(x, named) {
    const R = rows().filter((r) => r.cat === x.key), v = sum(R), by = new Map(); R.forEach((r) => { if (!r.raw) by.set(r.title, (by.get(r.title) || 0) + r.cents); }); seen = [x, v, R.length]; const P = [...by].sort((a, b) => b[1] - a[1]).slice(0, 4), [t, s] = against(x, v, R.length), n = Math.min(4, Math.max(R.length, P.length));
    return { h: 24 + 50 + 44 + n * LINE + (R.length > 4 ? 58 : 0) + 22 + (named ? 36 : 0), html: `<div class="in" data-key="in:${esc(x.n)}"><header><div>${named ? `<h4><b>${esc(x.n)}</b><span>${S().money(S().plain(x.v))}</span></h4>` : ''}<p>${S().say(t)}</p><small>${S().say(s)}</small></div><button type="button" class="x" data-cut="" aria-label="${w('x')}">${X}</button></header><div class="g${P.length > 1 ? ' two' : ''}">${P.length > 1 ? `<div class="l who"><h5>${w('who')}</h5>${P.map(([k, c]) => `<div><b>${esc(k)}</b><strong>${S().money(mad(c))}</strong><i><i style="--p:${(c / P[0][1]).toFixed(4)}"></i></i></div>`).join('')}</div>` : ''}<div class="l"><h5>${w('last')}</h5>${R.slice(0, 4).map((r) => line(r, r.title, r.day)).join('')}</div></div>${R.length > 4 ? `<button type="button" class="all" data-cut-all="${esc(x.n)}">${S().say(w('all', { n: R.length }))}</button>` : ''}</div>` };
  }

  /* ── where the money goes: each family takes the room it costs; the small ones share a block ── */
  L.kind('.xp-cats', (e) => { const l = $$('.xp-cat', e).map((b) => ({ n: one('.xp-cat-name', b), v: one('.xp-cat-amt', b), c: one('.xp-cat-pct', b), key: b.dataset.xpFilter, ic: icon(b) })); return { k: 'share', L: l, see: cat && past.k + (past.wait ? 'w' : '') + sum(rows()) }; }, { share: (b) => {
    const V = b.L.map((x) => parseFloat(x.c.replace(',', '.')) || .5), all = V.reduce((a, c) => a + c, 0), tiny = V.map((v, i) => i).filter((i) => V[i] / all < .085), few = new Set(tiny.length > 1 ? tiny : []), it = b.L.find((x) => x.n === cat); if (!it) cat = '';
    const see = it && inside(it, few.has(b.L.indexOf(it))), tip = (x) => ` data-tip="${esc(S().plain([x.n, x.v, x.c].join(', ')))}"`, hd = (x, c = '', o = '') => `<button type="button" class="hd${c}" data-cut="${esc(x.n)}" data-key="${esc(x.n)}" aria-expanded="${x.n === cat}" aria-label="${esc([x.n, x.v, x.c].join(', '))}"${tip(x)}${o}>${x.ic}<b>${esc(x.n)}</b>${c ? '' : `<span>${S().money(S().plain(x.v))}</span>`}<strong>${S().money(S().plain(x.c))}</strong></button>`;
    const A = b.L.map((x, i) => (few.has(i) ? '' : `<div class="c s${Math.min(i, 5)}${V[i] / all < .085 ? ' xs' : V[i] / all < .16 ? ' sm' : ''}${x === it ? ' is' : ''}" data-key="${esc(x.n)}" style="--g:${(V[i] / all).toFixed(4)}">${hd(x)}<em class="sl" aria-hidden="true"><bdi>${esc(S().plain(x.c))}</bdi></em>${x === it ? see.html : ''}</div>`)).filter(Boolean), on = few.has(b.L.indexOf(it));
    if (few.size) A.push(`<div class="c etc${on ? ' is' : ''}" data-key="etc" style="--g:${(tiny.reduce((n, i) => n + V[i], 0) / all).toFixed(4)}"><div class="nav">${tiny.map((i, n) => hd(b.L[i], b.L[i] === it ? ' it is' : ' it', ` style="--o:${n * 2}"`)).join('')}</div>${on ? see.html.replace('<div class="in"', `<div class="in" style="--o:${tiny.indexOf(b.L.indexOf(it)) * 2 + 1}"`) : ''}</div>`);
    return `<div class="pg-share${it ? ' one' : ''}" style="--k:${A.length - 1};--H:${Math.max(264, it ? see.h : 0)}px">${A.join('')}</div>`; } });

  /* One movement: the block takes the room the others leave, and what follows on the page slides by exactly what it grew.
     Widths are laid out inside the row alone; everything below only moves. */
  let tidy = 0, moves = [];
  const T0 = { duration: 620, easing: E }, top = (e) => e.getBoundingClientRect().top, move = (e, f, end) => { const a = e.animate(f, T0); moves.push(a); if (end) a.onfinish = a.oncancel = end; }, slide = (e, d) => move(e, [{ transform: `translateY(${d}px)` }, { transform: 'none' }]);
  function turn(n) {
    const o = own(), sec = o && $('[data-b="share"]', o), sh = sec && $('.pg-share', sec); if (!sh) return; if (n) before(); if (calm.matches || !sh.animate) { cat = n; L.now(); return; }
    const box = sec.closest('.sk-in'), col = getComputedStyle(sh).flexDirection === 'column', C = $$(':scope>.c', sh), I = col ? $$('.etc .it', sh) : [], F = [...sec.children].filter((e) => e !== sh && !e.contains(sh)), inTop = (e) => top(e) - top(e.closest('.c')), hold = n || cat, hd = () => $$('.hd', sh).find((e) => e.dataset.cut === hold), a0 = hd() ? top(hd()) : 0;
    for (let q = sec; q && q !== box; q = q.parentElement) F.push(...[...q.parentElement.children].filter((e) => e !== q)); if (!col && !cat) C.forEach((e) => e.style.setProperty('--w', e.offsetWidth + 'px'));
    /* where everything is, as it is seen: a press may come in the middle of a movement */
    clearTimeout(tidy); $$('.bye,.was', sh).forEach((e) => e.remove()); const was = $('.in', sh), from = was && was.parentElement, bye = was && was.cloneNode(true), y0 = F.map(top), c0 = C.map(top), h0 = C.map((e) => e.offsetHeight), i0 = I.map(inTop);
    if (bye) { bye.classList.add('bye'); bye.dataset.key = ''; bye.inert = true; Object.assign(bye.style, col ? { top: was.offsetTop + 'px' } : { width: was.offsetWidth + 'px', insetInlineStart: (root.dir === 'rtl' ? from.clientWidth - was.offsetLeft - was.offsetWidth : was.offsetLeft) + 'px' }); }
    moves.forEach((a) => a.cancel()); moves = []; cat = n; L.now();
    /* what was pressed stays under the finger, even when a block above it closes */
    const off = hd() ? top(hd()) - a0 : 0; if (box && Math.abs(off) > 1) box.scrollTop += off; const y1 = F.map(top), c1 = C.map(top), i1 = I.map(inTop), h1 = C.map((e) => e.offsetHeight);
    F.forEach((e, i) => { const d = y0[i] - y1[i]; if (d && Math.min(y0[i], y1[i]) < innerHeight + 120 && Math.max(y0[i], y1[i]) + e.offsetHeight > -120) slide(e, d); });
    if (col) {
      I.forEach((e, i) => { if (i0[i] !== i1[i]) slide(e, i0[i] - i1[i]); });
      /* the block that opens is unrolled; the one that closes is rolled up, and its colour with it */
      C.forEach((e, i) => { const d = c0[i] - c1[i], more = h1[i] - h0[i], cut = (h) => `inset(0 0 ${h}px 0 round 26px)`; if (more > 1) { move(e, [{ transform: `translateY(${d}px)`, clipPath: cut(more) }, { transform: 'none', clipPath: cut(0) }]); return; } if (d) slide(e, d); if (more > -2) return;
        const g = document.createElement('i'); g.className = 'was'; Object.assign(g.style, { top: e.offsetTop + 'px', width: '100%', height: h0[i] + 'px', background: getComputedStyle(e).backgroundColor }); sh.prepend(g); e.classList.add('roll'); move(g, [{ transform: `translateY(${d}px)`, clipPath: cut(0) }, { transform: 'none', clipPath: cut(-more) }], () => { g.remove(); e.classList.remove('roll'); }); });
    }
    if (bye && from.isConnected) { from.append(bye); const k = C.indexOf(from); if (col && h0[k] > h1[k]) move(bye, [{ clipPath: 'inset(0)' }, { clipPath: `inset(0 0 ${h0[k] - h1[k]}px 0)` }]); const gone = bye.animate([{ opacity: 1 }, { opacity: 0 }], { duration: col ? 120 : 170, fill: 'forwards' }); gone.onfinish = () => bye.remove(); }
    tidy = setTimeout(() => { if (!cat) C.forEach((e) => e.style.removeProperty('--w')); }, 680);
    if (n && box) { const e = col ? $('.in:not(.bye)', sh) : null, low = (e ? c1[C.indexOf(e.parentElement)] + e.offsetTop + e.offsetHeight + 96 : top(sh) + sh.offsetHeight + 24) - innerHeight, up = (col ? a0 : top(sh)) - top(box) - 24, d = Math.min(low, up); if (d > 0) box.scrollBy({ top: d, behavior: 'smooth' }); }
  }
  const list = (o) => { const l = $('[data-b="list"]', o), box = l && l.closest('.sk-in'); if (box) box.scrollTo({ top: box.scrollTop + l.getBoundingClientRect().top - box.getBoundingClientRect().top - 34, behavior: calm.matches ? 'auto' : 'smooth' }); };
  L.api.spend = { list, leave() { cat = ''; past = {}; } };

  document.addEventListener('pointerover', (e) => { if (e.target.closest && e.target.closest('.pg-share')) before(); }, { passive: true });
  document.addEventListener('click', (e) => {
    const o = e.target.closest && e.target.closest('.sk-own[data-own="expenses"]'); if (!o) return; const b = e.target.closest('[data-cut],[data-cut-all],.pg-share [data-paper]'); if (!b) return;
    if (b.dataset.paper) { const d = now(); if (d) d.open(b.dataset.paper); return; }
    if (b.dataset.cutAll) { const c = $$('.xp-cat', page() || document).find((q) => one('.xp-cat-name', q) === b.dataset.cutAll); if (c && c.getAttribute('aria-pressed') !== 'true') c.click(); L.now(); list(o); return; }
    turn(b.dataset.cut === cat ? '' : b.dataset.cut);
  });

  /* ── a day, a supplier: their purchases, from the very thing that was pressed ── */
  const name = (k) => { const c = $$('.xp-cat', page() || document).find((q) => q.dataset.xpFilter === k); return c ? one('.xp-cat-name', c) : ''; };
  function peek(b, e, t, R, day) {
    const M = R.slice(0, 60);
    window.KiwiSkyPop.open({ from: b, at: e, w: 430, cls: 'sp-see', label: t, html: `<h2 data-r>${S().say(t)}</h2>${R.length ? `<p class="v" data-r><b>${S().money(mad(sum(R)))}</b><span>${S().say(many(R.length))}</span></p><div class="l" data-r>${M.map((r) => (day ? line(r, r.title, [name(r.cat), r.how].filter((q) => q && q !== r.title).join(S().CM)) : line(r, r.day, [name(r.cat), r.how].filter(Boolean).join(S().CM)))).join('')}</div>` : `<p class="v" data-r><span>${w('nil')}</span></p>`}`,
      after(el, api) { el.addEventListener('click', (q) => { const p = q.target.closest('[data-paper]'), d = p && now(); if (d) api.close(() => d.open(p.dataset.paper)); }); } });
  }
  /* before anything of today's page hears it: it would only filter the list, far below */
  addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.sk-own[data-own="expenses"] :is(.pg-days button,[data-seek])'), d = b && now(); if (!d || !window.KiwiSkyPop) return; e.preventDefault(); e.stopImmediatePropagation();
    if (b.dataset.seek) { peek(b, e, b.dataset.seek, rows().filter((r) => !r.raw && r.title === b.dataset.seek), false); return; } if (b.classList.contains('no')) return;
    const day = d.days ? d.days[[...b.parentElement.children].indexOf(b)] : d.month + '-' + (b.dataset.key || '').slice(1).padStart(2, '0'), n = window.KiwiSkyDrawing.first(new Date(day + 'T12:00:00').toLocaleDateString(tag(), { weekday: 'long', day: 'numeric', month: 'long' })); peek(b, e, n[0].toUpperCase() + n.slice(1), rows().filter((r) => r.date === day), true);
  }, true);
  /* The page's own file comes while nobody is touching anything: its first opening then begins with the press, instead of
     being written in the middle of the movement (half a second without a frame on a slow phone, 31 December 2026). */
  const near = () => { const a = $('.sidebar [data-nav="expenses"]'), D = window.KiwiDashboardLoader; if (a && !a.hidden && D && (window.__kiwiRole || 'owner') === 'owner') D.load('expenses').catch(() => {}); };
  const soon = () => setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(near, { timeout: 5000 }) : near()), 3000);
  if ((window.KiwiSkyHome || {}).up) soon(); else addEventListener('kiwi:sky-up', soon, { once: true });
})();
