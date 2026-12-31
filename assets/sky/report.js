/* Kiwi · Rapport journalier, under the living sky (owner, 29 Dec 2026), drawn from nothing.
 *
 * The shipped report (assets/day-report-dash.js) is asked to write itself in memory: the
 * page it would have opened is caught before it reaches the screen. Its figures and its
 * words are read there, section by section, and set in type here. A section this file has
 * never heard of is still set, so nothing the report says can be missing. Its own buttons
 * (print, export, month) are the ones that act. No amount is worked out here. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)'), g = () => window.gsap;
  const I = { print: 'M640-640v-120H320v120h-80v-200h480v200h-80Zm-480 80h640-640Zm560 100q17 0 28.5-11.5T760-500q0-17-11.5-28.5T720-540q-17 0-28.5 11.5T680-500q0 17 11.5 28.5T720-460Zm-80 260v-160H320v160h320Zm80 80H240v-160H80v-240q0-51 35-85.5t85-34.5h560q51 0 85.5 34.5T880-520v240H720v160Zm80-240v-160q0-17-11.5-28.5T760-560H200q-17 0-28.5 11.5T160-520v160h80v-80h480v80h80Z', csv: 'M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z', month: 'M200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-80h80v80h320v-80h80v80h40q33 0 56.5 23.5T840-720v560q0 33-23.5 56.5T760-80H200Zm0-80h560v-400H200v400Zm0-480h560v-80H200v80Zm0 0v-80 80Zm280 240q-17 0-28.5-11.5T440-440q0-17 11.5-28.5T480-480q17 0 28.5 11.5T520-440q0 17-11.5 28.5T480-400Zm-188.5-11.5Q280-423 280-440t11.5-28.5Q303-480 320-480t28.5 11.5Q360-457 360-440t-11.5 28.5Q337-400 320-400t-28.5-11.5ZM640-400q-17 0-28.5-11.5T600-440q0-17 11.5-28.5T640-480q17 0 28.5 11.5T680-440q0 17-11.5 28.5T640-400ZM480-240q-17 0-28.5-11.5T440-280q0-17 11.5-28.5T480-320q17 0 28.5 11.5T520-280q0 17-11.5 28.5T480-240Zm-188.5-11.5Q280-263 280-280t11.5-28.5Q303-320 320-320t28.5 11.5Q360-297 360-280t-11.5 28.5Q337-240 320-240t-28.5-11.5ZM640-240q-17 0-28.5-11.5T600-280q0-17 11.5-28.5T640-320q17 0 28.5 11.5T680-280q0 17-11.5 28.5T640-240Z', ok: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z' };
  const W = {
    fr: { gap: 'Écart de caisse', today: 'Aujourd’hui', yest: 'Hier', cal: 'Dates', print: 'Imprimer', csv: 'Exporter', month: 'Fin de mois', less: '{p} de moins que {d}', more: '{p} de plus que {d}', same: 'Autant que {d}', none: 'Pas de comparaison pour {d}', days: 'Les 14 derniers jours', podium: 'Ce qui a fait la journée', sofar: 'jusqu’ici' },
    en: { gap: 'Till difference', today: 'Today', yest: 'Yesterday', cal: 'Dates', print: 'Print', csv: 'Export', month: 'Month end', less: '{p} less than {d}', more: '{p} more than {d}', same: 'Same as {d}', none: 'Nothing to compare with for {d}', days: 'The last 14 days', podium: 'What made the day', sofar: 'so far' },
    ar: { gap: 'فرق الصندوق', today: 'اليوم', yest: 'أمس', cal: 'التواريخ', print: 'طباعة', csv: 'تصدير', month: 'نهاية الشهر', less: 'أقل بـ {p} من {d}', more: 'أكثر بـ {p} من {d}', same: 'مثل {d}', none: 'لا مقارنة مع {d}', days: 'آخر 14 يومًا', podium: 'ما صنع اليوم', sofar: 'حتى الآن' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]), arc = (t) => window.KiwiSkyDrawing.comma(t), esc = (s) => String(s == null ? '' : arc(s)).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), fig = (x) => `<bdi dir="${/[\u0600-\u06ff]/.test(x) ? 'auto' : 'ltr'}">${esc(x)}</bdi>`;
  const T = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : ''), one = (s, r) => (r ? T($(s, r)) : ''), ic = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`, val = (t) => window.KiwiSkyHome.val(t);
  const Dr = () => window.KiwiDayReport, Hm = () => window.KiwiSkyHome;
  let host, el = {}, on = false, D = null, src = null, sig = '', day = '';

  /* ── the shipped report, written in memory ── */
  function memory(call) {
    const K = window.Kiwi, real = K.appPage; let got = null;
    K.appPage = (nav, o) => { const e = document.createElement('div'); e.innerHTML = `<header>${o.actions || ''}</header><main>${o.body || ''}</main>`; got = { nav, title: o.title, subtitle: o.subtitle || '', el: e }; return got; };
    try { call(); } finally { K.appPage = real; } return got;
  }
  const HEAD = '.kpg-card-head,.kdr-h', amount = (t) => t.replace(/\s*(MAD|درهم|DH)\s*$/, '');
  /* on this page, and on this page only, the gap is the drawer's */ const till = (t) => (/^(Écart|Difference|الفرق)$/.test(t) ? w('gap') : t);
  /* what is weighed is said by its weight: « Olives vertes, 2,4 kg », not « Olives vertes (kg), 2.4 articles » */
  const heavy = (x, k) => { const m = /^(.+) \((kg|L)\)$/.exec(x.n); if (m) { x.n = m[1]; x[k] = String(x[k]).replace(/^([\d.,]+).*$/, (z, a) => (lang() === 'en' ? a : a.replace('.', ',')) + '\u00a0' + m[2]); } return x; };
  /* no rate is known for any sale: how much of it is VAT is not known either, and « 0 MAD » would say it is */
  const taxed = (p) => { const u = p.rows.find((r) => /^(Taux non renseigné|Rate not set|النسبة غير محددة)/.test(r.l || '')); if (u && p.rows.some((r) => /^(TTC|Incl|شامل|المجموع)/i.test(r.l || '') && r.v === u.v)) { p.a = ''; p.rows = p.rows.filter((r) => r.note || r === u); } return p; };
  function read(p) {
    const b = $('main', p.el), cards = $$('.kpg-card', b), F = $$('.kx-kpi', b).map((k) => ({ l: till(one('.l', k)), v: [...$('.v', k).childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim(), u: one('.v .u', k), d: one('.d b', k), dt: one('.d', k), warn: k.classList.contains('warn') }));
    const out = { sub: p.subtitle, figs: F, badge: $('.kpg-badge', b) && { t: one('.kpg-badge', b), ok: $('.kpg-badge', b).classList.contains('good') }, days: null, hours: null, top: null, cats: null, parts: [], can: { print: !!$('[data-kdr=print]', p.el), csv: !!$('[data-kdr=csv]', p.el), month: !!$('[data-kdr=month]', p.el) } };
    const empty = $('.kx-empty', b); if (empty) out.empty = { wait: empty.getAttribute('role') === 'status', t: one('h3', empty), s: one('p', empty), go: $('[data-day]', empty) && { d: $('[data-day]', empty).dataset.day, t: T($('[data-day]', empty)) } };
    cards.forEach((c) => {
      const h = $(HEAD, c), title = h ? one('h2,span', h) : '', aside = h ? T($('h2', h) ? $('span', h) : $('em', h)) : '';
      if (c.classList.contains('kdr-days')) { out.days = { t: title, a: aside, L: $$('.kdr-sd', c).map((x) => { const q = first(x.getAttribute('aria-label')).split(' · '); return { d: x.dataset.day, n: one('.kdr-sd-n', x), p: parseFloat($('.kdr-sd-b', x).style.height) / 100 || 0, name: q[0], v: q[1] || '', k: q[2] || '', is: x.classList.contains('is-sel'), no: x.classList.contains('is-void') }; }) }; return; }
      if ($('.kdr-hrs', c)) { out.hours = { t: title, a: aside, s: one('.kdr-idl', c), L: $$('.kdr-hr', c).map((x) => { const q = x.title.split(' · '); return { h: q[0], v: x.classList.contains('is-void') ? '' : q[1] || '', k: q[2] || '', p: x.classList.contains('is-void') ? 0 : parseFloat($('.kdr-hr-b', x).style.height) / 100 || 0, top: x.classList.contains('is-peak') }; }) }; return; }
      if ($('.kdr-top-i', c)) { out.top = $$('.kdr-top-i', c).map((x) => { const s = one('.kdr-top-s', x).split(' · '); return heavy({ n: one('.kdr-top-n', x), k: s[0], v: s[1] || '' }, 'k'); }); return; }
      if ($('.kdr-grp', c)) { out.cats = { t: title, L: $$('.kdr-grp', c).map((x) => ({ n: one('.kdr-cat-n', x), v: one('.kdr-cat-v', x), k: one('.kdr-cat-f span:last-child', x).split(' · ')[0], P: $$('.kdr-p', x).map((y) => heavy({ q: one('.kdr-p-q', y).replace('×', ''), n: one('.kdr-p-n', y), v: one('.kdr-p-t', y) }, 'q')) })), rows: rows(c, '.kdr-grp') }; return; }
      out.parts.push(taxed({ t: title, a: aside, rows: rows(c) }));
    }); return out;
  }
  /* any other section: its lines in order, whatever they are */
  function rows(c, skip) {
    const out = []; (function walk(e) { [...e.children].forEach((x) => { if (x.matches(HEAD) || skip && x.matches(skip)) return; if (x.matches('.kdr-r')) out.push({ l: till(one('.kdr-r-l', x)), v: one('.kdr-r-v', x), m: x.classList.contains('is-total') ? 'total' : x.classList.contains('is-sub') ? 'sub' : '' }); else if ($('.kdr-r,.kdr-note', x)) walk(x); else if (x.tagName === 'TABLE') $$('tr', x).forEach((r) => { const q = $$('td,th', r).map(T); if (q.length) out.push({ l: q.slice(0, -1).join(', '), v: q[q.length - 1] }); }); else if (T(x)) out.push({ note: T(x) }); }); })(c); return out;
  }

  /* ── drawn ── */
  const write = (d) => memory(() => { const f = window.Kiwi.handlers['nav-rapport']; (f.shipped || f)(null, d || undefined); });
  /* what the books hold right now: while it does not move, the report is not written again */
  const books = () => { const S = window.KiwiSales && window.KiwiSales.list && window.KiwiSales.list(), h = window.KiwiDateRange.home().hero; return [S ? S.length : 0, S && S.length ? S[S.length - 1].ts : 0, h && h.amountText, Dr().today()].join(); };
  let ahead = null, seen = '', due = 0, growth = 0, old = false, spoke = '';
  /* several things may say so at once: the page is written again a single time */
  const soon = () => { if (!on) { ahead = null; old = true; return; } clearTimeout(due); due = setTimeout(() => { if (on) load(); }, 90); };
  function load(d, o = {}) {
    if (!on) return; const p = o.first && ahead ? ahead : write(d || day); ahead = null; seen = books(); old = false; spoke = lang(); if (!p) return; const n = read(p), to = n.days && (n.days.L.find((x) => x.is) || {}).d, B = window.KiwiSkyBooks, way = n.empty && !n.empty.wait && B && B.way('sales'); /* its sales are on their way: that is not a day without any */ if (way) Object.assign(n, { empty: { ...B.way.say('sales'), wait: true, way }, days: null, figs: [], parts: [] });
    /* a day already in the row: the row stays where it is, only the colour moves */
    if (D && D.days && !o.first && to && to !== day && D.days.L.some((x) => x.d === to)) n.days = { ...D.days, L: D.days.L.map((x) => ({ ...x, is: x.d === to })) };
    const s = lang() + JSON.stringify(n); src = p; if (s === sig && !o.force) return; const was = D; sig = s; D = n; const sel = D.days && D.days.L.find((x) => x.is); day = sel ? sel.d : way && to || d || day; draw(was, o);
  }
  /* « vendredi 1er janvier » */ const first = (t) => window.KiwiSkyDrawing.first(t);
  const dateText = () => { const t = (D.days && D.days.L.find((x) => x.is) || {}).name || first(D.sub.split(' · ').pop().replace(/ \d{4}$/, '')); return t[0].toUpperCase() + t.slice(1); };
  const h3 = (t, s = '', tip = false) => `<header class="ns-h" data-r><div><h3>${esc(t)}</h3>${s || tip ? `<p>${esc(s)}</p>` : ''}</div></header>`;
  /* a day that is not over is not compared with a whole one */
  const running = () => day === Dr().today() && !(D.badge && /cl[oô]tur|closed|مُ?قفل/i.test(D.badge.t));
  function versus(f) { if (!f.dt || running() || /* the past is still arriving: a comparison with a part of it would be false */ window.KiwiSkyBooks && window.KiwiSkyBooks.way('sales')) return ''; const d = f.dt.replace(f.d, '').replace(/^\s*(vs\.?|مقابل|مقارنة\s+(?:مع|بـ?))\s*/i, '').split(' · ')[0].trim(), p = f.d.replace(/^[+−-]/, '').trim(); if (!f.d) return w('none', { d }); return /^[−-]/.test(f.d) ? w('less', { p, d }) : /^0/.test(p) ? w('same', { d }) : w('more', { p, d }); }
  function draw(was, o) {
    const f = D.figs[0], t = Dr().today(), y = Dr().shiftDay(t, -1); $$('[data-r]', el.per).forEach((b) => { const is = b.dataset.r === 't' ? day === t : b.dataset.r === 'y' ? day === y : day !== t && day !== y; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); }); ['print', 'csv', 'month'].forEach((k) => { $(`[data-x=${k}]`, host).hidden = !D.can[k]; });
    el.date.textContent = dateText(); el.tag.hidden = !D.badge; if (D.badge) { el.tag.textContent = D.badge.t; el.tag.classList.toggle('ok', D.badge.ok); }
    el.big.hidden = !f; if (f) { Hm().roll(el.num, f.v, { force: o.first }); el.unit.textContent = f.u; const v = versus(f); el.vs.textContent = v ? `${f.l}. ${v}` : running() ? `${f.l}, ${w('sofar')}` : f.l; el.vs.className = 'rp-vs' + (!v ? '' : /^[−-]/.test(f.d) ? ' dn' : /^\+/.test(f.d) ? ' up' : ''); }
    el.vs.hidden = !f; el.nil.hidden = !D.empty; el.nil.classList.toggle('wait', !!(D.empty && D.empty.wait)); el.nil.classList.toggle('way', !!(D.empty && D.empty.way === 'read')); /* its date stands where it will stand */ el.nil.closest('.rp-hero').classList.toggle('wt', !!(D.empty && D.empty.way)); if (D.empty) el.nil.innerHTML = `<b>${esc(D.empty.t)}</b><span>${esc(D.empty.s)}</span>${D.empty.go ? `<button type="button" class="ns-l" data-day="${esc(D.empty.go.d)}"><span>${esc(D.empty.go.t)}</span></button>` : ''}`;
    days(); el.rest.innerHTML = rest(); if (o.first || calm.matches || !g()) return; g().fromTo(el.rest.children, { opacity: .2, y: 10 }, { opacity: 1, y: 0, duration: .55, stagger: .03, ease: 'expo.out', clearProps: 'transform,opacity' }); grow(el.rest);
  }
  /* fourteen days: each one a button, the chosen one in the colour of the sky */
  function days() {
    const L = D.days ? D.days.L : [], old = el.days.children.length === L.length; if (!old) el.days.innerHTML = L.map(() => '<button type="button"><i></i><small></small></button>').join('');
    [...el.days.children].forEach((b, i) => { const x = L[i]; b.dataset.day = x.d; b.className = (x.is ? 'is' : '') + (x.no ? ' no' : ''); b.setAttribute('aria-label', [x.name, x.v, x.k].filter(Boolean).join(', ')); b.setAttribute('aria-pressed', x.is); b.firstElementChild.style.setProperty('--h', Math.max(.02, x.p)); b.lastElementChild.textContent = x.n; }); el.say.textContent = D.days ? arc(`${D.days.t}, ${D.days.a}`) : '';
  }
  const photo = (n) => { const P = window.KiwiSkyPages.transactions; if (!P) return ''; const s = P.photo({ name: n }); if (s) return s; if (!photo.demo || photo.l !== lang()) { photo.demo = new Map(); photo.l = lang(); if (window.KiwiHomeChannels.demo()) window.KiwiDemoClock.getSales(3).forEach((r) => r.lines.forEach((l) => { if (l.photo) photo.demo.set(l.name, 'assets/' + l.photo + '.webp'); })); } return photo.demo.get(n) || ''; };
  /* what a rate is made of goes under it, and a word the part's own title says is not repeated beside each amount */
  const line = (r, i, L, t = '') => { if (r.note) return `<p class="rp-note">${esc(r.note.replace(/ · /g, ', '))}</p>`; const [a, ...z] = String(r.l).split(' · '), m = /^([\p{L}.]+)\s+(?=[-−]?\d)/u.exec(r.v), v = m && t.split(/\s+/).includes(m[1]) ? r.v.slice(m[0].length) : r.v; return `<div class="${r.m || ''}${z.length ? ' two' : ''}"><span>${esc(a)}${z.length ? `<small>${esc(z.join(', '))}</small>` : ''}</span><b>${fig(v)}</b></div>`; };
  function rest() {
    const A = [], F = D.figs.slice(1);
    if (F.length) A.push(`<section class="rp-figs">${F.map((x) => `<div${x.warn ? ' class="warn"' : ''}><span>${esc(x.l)}</span><p><b>${fig(x.v)}</b><i>${esc(x.u)}</i></p><small>${x.d && esc(versus(x)) || '&nbsp;'}</small></div>`).join('')}</section>`);
    if (D.hours) A.push(`<section class="rp-hours">${h3(D.hours.t, [D.hours.a, D.hours.s].filter(Boolean).join('. ').replace(/ · (\p{Lu}(?=\p{Ll}))?/gu, (m, c) => ', ' + (c || '').toLowerCase()), true)}<div class="rp-hr">${D.hours.L.map((x, i) => { const tip = esc([x.h, x.v, x.k].filter(Boolean).join(', ')); return `<div role="img" tabindex="${i ? -1 : 0}" aria-label="${tip}" data-tip="${tip}"${x.top ? ' class="top"' : ''}><i style="--h:${x.v ? Math.max(.03, x.p) : .008}" data-up></i><small>${esc(x.h)}</small></div>`; }).join('')}</div></section>`);
    if (D.top) A.push(`<section>${h3(w('podium'))}<div class="rp-top">${D.top.map((x, i) => { const u = photo(x.n); return `<article class="p${i}${u ? '' : ' np'}" data-r>${u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">` : ''}<h4>${esc(x.n)}</h4><p>${esc(x.k)}</p><b>${fig(amount(x.v))}<em>${esc(x.v.slice(amount(x.v).length).trim())}</em></b></article>`; }).join('')}</div></section>`);
    if (D.parts.length) A.push(`<section class="rp-two">${D.parts.map((p) => `<div class="rp-part" data-r><header><h3>${esc(p.t)}</h3>${p.a ? `<span>${fig(p.a)}</span>` : ''}</header>${p.rows.map((r, i, Q) => line(r, i, Q, p.t)).join('')}</div>`).join('')}</section>`);
    if (D.cats) A.push(`<section>${h3(D.cats.t)}<div class="rp-cats${D.cats.L.length < 2 ? ' one' : ''}">${D.cats.L.map((c) => { const m = Math.max(1, ...c.P.map((p) => val(p.v))); return `<div data-r><header><h4>${esc(c.n)}</h4><span>${esc(c.k)}</span><b>${fig(amount(c.v))}<em>${esc(c.v.slice(amount(c.v).length).trim())}</em></b></header><ul>${c.P.map((p) => { const u = photo(p.n); return `<li><i style="--p:${Math.max(0, val(p.v) / m).toFixed(4)}" data-grow></i>${u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">` : ''}<span>${esc(p.n)}<small>${fig(p.q)}</small></span><b>${fig(amount(p.v))}</b></li>`; }).join('')}</ul></div>`; }).join('')}</div>${D.cats.rows.length ? `<div class="rp-part end">${D.cats.rows.map(line).join('')}</div>` : ''}</section>`);
    return A.join('');
  }
  function grow(r) { if (calm.matches || !g()) return; const u = $$('[data-up]', r), q = $$('[data-grow]', r).slice(0, 40); if (u.length) g().fromTo(u, { scaleY: 0 }, { scaleY: 1, duration: .95, stagger: .018, ease: 'elastic.out(1,.72)', clearProps: 'transform' }); if (q.length) g().fromTo(q, { scaleX: 0 }, { scaleX: 1, duration: .9, stagger: .02, delay: .1, ease: 'expo.out', clearProps: 'transform' }); }

  function mount(h) {
    host = h; h.innerHTML = `<div class="op-top rs-top">${['month', 'csv', 'print'].map((k) => `<button type="button" class="ns-l${k === 'print' ? ' k' : ''}" data-x="${k}">${ic(k)}<span></span></button>`).join('')}</div>
      <div class="rs-slot"></div><div class="op-bar"><div class="sk-mode op-per" data-lens-demo role="group"><button type="button" data-lens-item data-r="t"></button><button type="button" data-lens-item data-r="y"></button><button type="button" data-lens-item data-r="c"></button></div><em class="rp-tag" hidden></em></div><div class="rp-pick" hidden></div>
      <div class="rp-hero"><div><p class="rp-date"></p><p class="rp-big"><b></b><i></i></p><p class="rp-vs"></p><div class="rp-empty" hidden></div></div><div class="rp-week"><div class="rp-days" role="group"></div><p></p></div></div><div class="rp-rest"></div>`;
    el = { per: $('.op-per', h), tag: $('.rp-tag', h), date: $('.rp-date', h), big: $('.rp-big', h), num: $('.rp-big b', h), unit: $('.rp-big i', h), vs: $('.rp-vs', h), nil: $('.rp-empty', h), days: $('.rp-days', h), say: $('.rp-week p', h), rest: $('.rp-rest', h), pick: $('.rp-pick', h) }; words();
    h.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const q = b.dataset, r = b.getBoundingClientRect(); if (q.x) { const s = src && $(`[data-kdr=${q.x}]`, src.el); if (s) s.click(); return; } const t = Dr().today();
      if (q.r === 'c') { Hm().calendar(b, (o) => { window.KiwiDateRange.mountDaySelector(el.pick, { value: day, offsets: [0, 1], onChange: (d) => load(d) }); return $('.dr-control', el.pick); }); return; } if (q.r) { load(q.r === 't' ? t : Dr().shiftDay(t, -1)); return; } if (q.day) { window.KiwiSky.ripple(r.left + r.width / 2, r.top, .5); load(q.day); }
    });
    const preview = (bar) => { const s = $('.rp-hours .ns-h p', h); if (s) { if (s._t == null) s._t = s.textContent; s.textContent = bar ? bar.dataset.tip : s._t; } };
    h.addEventListener('pointerover', (e) => { const b = e.target.closest('.rp-days button'); if (D && D.days) el.say.textContent = arc(b ? b.getAttribute('aria-label') : `${D.days.t}, ${D.days.a}`); preview(e.target.closest('[data-tip]') || $('[data-tip]:focus', h)); });
    h.addEventListener('pointerleave', () => preview($('[data-tip]:focus', h)));
    el.rest.addEventListener('focusin', (e) => { if (e.target.matches('[data-tip]')) preview(e.target); });
    el.rest.addEventListener('focusout', (e) => { if (e.target.matches('[data-tip]')) preview(null); });
    el.rest.addEventListener('keydown', (e) => {
      if (!e.target.matches('[data-tip]')) return; const L = $$('[data-tip]', el.rest), i = L.indexOf(e.target), d = root.dir === 'rtl' ? -1 : 1;
      const j = { ArrowRight: i + d, ArrowLeft: i - d, Home: 0, End: L.length - 1 }[e.key]; if (j == null) return;
      e.preventDefault(); if (L[j]) { e.target.tabIndex = -1; L[j].tabIndex = 0; L[j].focus(); }
    });
    el.days.addEventListener('keydown', (e) => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!n) return; e.preventDefault(); const L = [...el.days.children], i = L.indexOf(document.activeElement), k = L[i + (root.dir === 'rtl' ? -n : n)]; if (k) k.focus(); });
    addEventListener('kiwi:home-model', () => { if (on && books() !== seen) soon(); }); ['kiwi-report-changed', 'kiwi:arrived'].forEach((n) => document.addEventListener(n, soon)); addEventListener('kiwi:venuechange', () => { src = ahead = null; }); addEventListener('kiwi:langchange', () => { words(); if (on) load('', { force: true }); });
  }
  function words() { if (!host) return; ['month', 'csv', 'print'].forEach((k) => { $(`[data-x=${k}] span`, host).textContent = w(k); $(`[data-x=${k}]`, host).setAttribute('aria-label', w(k)); }); $('[data-r=t]', el.per).textContent = w('today'); $('[data-r=y]', el.per).textContent = w('yest'); $('[data-r=c]', el.per).textContent = w('cal'); el.days.setAttribute('aria-label', w('days')); }
  /* one entry of the menu for this page and the reports of a period (live.js): one title, one row of buttons (report-tabs.js) */
  const joined = () => { const a = $('.sidebar [data-nav="rapport"]'); return !!a && a.classList.contains('sk-half'); };
  Object.assign(window.KiwiSkyPages, { rapport: {
    title: () => ($(`.sidebar [data-nav="${joined() ? 'reports' : 'rapport'}"] span`) || {}).textContent || 'Rapport journalier', mount,
    /* the finger is down: the report is written before the page starts to move */
    prepare() { if (!on) ahead = write(''); },
    enter(arg, say, from) { /* back from the reports of a period, and nothing was sold meanwhile: the day that was being read, as it was left */ const again = from === 'reports' && !(arg && arg.day) && src && !old && spoke === lang() && seen === books(); on = true; if (again) ahead = src; else { sig = ''; day = ''; } if (joined()) host.dispatchEvent(new CustomEvent('kiwi:report-tabs', { bubbles: true, detail: { id: 'rapport' } })); load(arg && arg.day || '', { first: true }); if (!D || !g() || calm.matches) return; const late = from === 'reports' ? .1 : 0; g().fromTo([...(from === 'reports' ? [] : [$('.op-top', host), $('.rs-slot', host)]), ...$('.op-bar', host).children, el.date, el.unit, el.vs, el.say], { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: .8, delay: late, stagger: .045, ease: 'expo.out', clearProps: 'transform,opacity' }); g().fromTo($$('.rp-days i', host), { scaleY: 0 }, { scaleY: 1, duration: 1, stagger: .03, delay: .1 + late, ease: 'elastic.out(1,.75)', clearProps: 'transform' }); g().fromTo(el.rest.children, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: .9, stagger: .07, delay: .22 + late, ease: 'expo.out', clearProps: 'transform,opacity' }); growth = setTimeout(() => { if (on) grow(el.rest); }, 240 + late * 1000); },
    photo, ask(x) { if (x.day) load(x.day); }, leave() { on = false; clearTimeout(due); clearTimeout(growth); }, back: () => false, get state() { return { D, day }; }
  } });
})();
