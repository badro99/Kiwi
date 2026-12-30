/* Kiwi · Rapports, under the living sky (owner, 29 Dec 2026), drawn from nothing.
 *
 * The shipped page (assets/pages-pro/reports-hub.js) works the thirteen reports out and hands
 * them over through « kiwi-reports-ask »: the data, and each report as it would have written it.
 * That writing is read block by block (figures, tables, steps, rows, notes) and set in type here;
 * the week is drawn from the data itself, the hours and the days by assets/sky/report-chart.js, the money of the
 * sales by assets/sky/flow.js. A block this file has never
 * met is shown as it came, so no report can lose a line. No amount is worked out here. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)'), g = () => window.gsap, Hm = () => window.KiwiSkyHome, V = () => window.KiwiReportViews, chart = () => window.KiwiSkyReportChart, money = () => window.KiwiSkyFlow;
  const I = { down: 'M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z', print: 'M640-640v-120H320v120h-80v-200h480v200h-80Zm-480 80h640-640Zm560 100q17 0 28.5-11.5T760-500q0-17-11.5-28.5T720-540q-17 0-28.5 11.5T680-500q0 17 11.5 28.5T720-460Zm-80 260v-160H320v160h320Zm80 80H240v-160H80v-240q0-51 35-85.5t85-34.5h560q51 0 85.5 34.5T880-520v240H720v160Zm80-240v-160q0-17-11.5-28.5T760-560H200q-17 0-28.5 11.5T160-520v160h80v-80h480v80h80Z', csv: 'M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z', share: 'M680-80q-50 0-85-35t-35-85q0-6 3-28L282-392q-16 15-37 23.5t-45 8.5q-50 0-85-35t-35-85q0-50 35-85t85-35q24 0 45 8.5t37 23.5l281-164q-2-7-2.5-13.5T560-760q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35q-24 0-45-8.5T598-672L317-508q2 7 2.5 13.5t.5 14.5q0 8-.5 14.5T317-452l281 164q16-15 37-23.5t45-8.5q50 0 85 35t35 85q0 50-35 85t-85 35Zm0-80q17 0 28.5-11.5T720-200q0-17-11.5-28.5T680-240q-17 0-28.5 11.5T640-200q0 17 11.5 28.5T680-160ZM200-440q17 0 28.5-11.5T240-480q0-17-11.5-28.5T200-520q-17 0-28.5 11.5T160-480q0 17 11.5 28.5T200-440Zm508.5-291.5Q720-743 720-760t-11.5-28.5Q697-800 680-800t-28.5 11.5Q640-777 640-760t11.5 28.5Q663-720 680-720t28.5-11.5ZM680-200ZM200-480Zm480-280Z', go: 'M647-440H160v-80h487L423-744l57-56 320 320-320 320-57-56 224-224Z' };
  const W = {
    fr: { csv: 'Exporter', print: 'Imprimer', share: 'Partager', per: 'Période', site: 'Établissement', kinds: 'Rapports', others: 'Et aussi', all: 'Tous les établissements', avg: '{d}, {h} h, {v} en moyenne', row: '{a} sur {b}' },
    en: { csv: 'Export', print: 'Print', share: 'Share', per: 'Period', site: 'Location', kinds: 'Reports', others: 'And also', all: 'All locations', avg: '{d}, {h}:00, {v} on average', row: '{a} of {b}' },
    ar: { csv: 'تصدير', print: 'طباعة', share: 'مشاركة', per: 'الفترة', site: 'المؤسسة', kinds: 'التقارير', others: 'وأيضًا', all: 'كل المؤسسات', avg: '{d}، {h}:00، {v} في المعدل', row: '{a} من {b}' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]), arc = (t) => window.KiwiSkyDrawing.comma(t), esc = (s) => String(s == null ? '' : arc(s)).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), fig = (x) => `<bdi dir="${/[\u0600-\u06ff]/.test(x) ? 'auto' : 'ltr'}">${esc(x)}</bdi>`;
  /* the spaces that hold « 5 % » together are kept */
  const T = (e) => (e ? e.textContent.replace(/[ \t\r\n]+/g, ' ').replace(/\u202f/g, '\u00a0').trim().replace(/Orderpro/g, 'OrderPro') : ''), one = (s, r) => (r ? T($(s, r)) : ''), icon = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`, H = () => window.Kiwi.handlers;
  let host, el = {}, on = false, M = null, sig = '', first = false, quiet = false, ahead = null;

  document.addEventListener('kiwi-reports-ask', (e) => { if (on || quiet) e.detail.take = take; });
  function take(m) { if (!on) { ahead = m; return; } quiet = false; const s = lang() + JSON.stringify([m.report, m.preset, m.site, m.html, m.lede, m.loading, m.sites.length]); if (s === sig) return; const turned = !M || M.report !== m.report; sig = s; M = m; draw(turned); }

  /* ── reading a report as it was written ── */
  const way = (e) => (e && e.classList.contains('up') ? ' up' : e && e.classList.contains('down') ? ' dn' : ''), deltaOf = (r) => { const e = $('.rp-d', r); return e ? { t: T(e), c: way(e) } : null; };
  function blocks(rootEl) {
    const out = []; let head = null; const add = (x) => { if (head) { x.h = head; head = null; } out.push(x); };
    (function walk(e) { [...e.children].forEach((x) => {
      if (x.matches('style,.rp-legend,.rp-ax,.kt-axis,.rp-skel,.rp-peak,.mn-bar')) return;
      if (x.matches('.mn-card') && $('.mn-flow', x)) { const m = money().read(x); head = { t: m.h, s: '' }; add({ k: 'flow', m }); return; }
      if (x.matches('.mn-n')) { add({ k: 'big', v: T(x), s: '', c: x.classList.contains('bad') ? 'dn' : '' }); return; }
      if (x.matches('.mn-parts')) { const bar = $$('.mn-bar i', x.parentElement); add({ k: 'worth', bar: bar.length > 1, L: $$('.mn-row', x).map((r, i) => { const n = $('span', r).cloneNode(true), s = one('small', n); $$('small', n).forEach((q) => q.remove()); return { n: T(n), s, v: T($('b', r)), p: bar[i] ? parseFloat(bar[i].style.getPropertyValue('--w')) : 0, o: parseFloat(r.style.getPropertyValue('--o')) || 1 }; }) }); return; }
      if (x.matches('.mn-sum')) { add({ k: 'steps', L: [...x.children].map((q) => ({ l: one('span', q), v: one('b', q), m: q.classList.contains('tot') ? 'total' : '', p: '' })) }); return; }
      /* a set menu: how many, the choice guests make most, then each step with what they take */
      if (x.matches('.rp-strip,[data-kpg-lens]')) { const n = x.matches('.rp-strip') ? x : x.parentElement; add({ k: 'pick', t: n.getAttribute('aria-label') || '', L: $$('button', x).map((b) => ({ t: T(b.firstChild.nodeType === 3 ? { textContent: b.firstChild.data } : b), n: one('small', b), on: b.classList.contains('on'), a: b.dataset.action, g: b.dataset.arg })) }); return; }
      if (x.matches('.fx-card')) {
        const h = $('h3', x).cloneNode(true), s = one('small', h), c = $('.fx-combo', x); $$('small', h).forEach((q) => q.remove()); head = { t: T(h), s };
        add({ k: 'fx', st: $$('.fx-stats > span', x).map((q) => { const z = deltaOf(q), c = q.cloneNode(true); $$('.rp-d', c).forEach((n) => n.remove()); $$('b', c).forEach((n) => n.replaceWith(` ${n.textContent} `)); return { t: T(c), d: z && z.t.length > 1 ? z : null }; }), c: c && { l: one('span', c), L: $$('b', c).map(T), n: one('em', c).replace(/ · /g, ', ') }, S: $$('.fx-slot', x).map((q) => ({ t: one('h4', q), m: one('.fx-more', q), L: $$('.fx-row', q).map((r) => ({ n: one('.nm', r), v: one('.v b', r), s: T($('.v', r)).slice(one('.v b', r).length).replace(/ · /g, ', ').trim(), p: (parseFloat($('.bar i', r).style.width) || 0) / 100, c: r.classList.contains('none') ? 'none' : r.classList.contains('top') ? 'top' : '' })) })) });
        $$(':scope > .rp-note', x).forEach((q) => add({ k: 'note', t: T(q) })); return;
      }
      if (x.matches('.cp,form,select')) { add({ k: 'raw', e: x }); return; }
      if (x.matches('details')) { const c = x.cloneNode(true), t = one('summary', c); $('summary', c).remove(); add({ k: 'more', t, L: blocks(c) }); return; }
      if (x.matches('.kx-kpi-strip')) { add({ k: 'figs', L: $$('.kx-kpi', x).map((q) => { const d = $('.d', q), z = deltaOf(q), all = T(d); return { l: one('.l', q), v: [...$('.v', q).childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim(), u: one('.v .u', q), d: z && z.t.length > 1 ? z : null, n: (z ? all.replace(z.t, '') : all).replace(/ · /g, ', ').trim() }; }) }); return; }
      if (x.matches('h3,h4')) { head = { t: T(x), s: '' }; return; }
      if (x.matches('.rp-plot') || x.matches('svg.rp-chart')) { add({ k: 'chart' }); return; }
      if (x.matches('table')) { add({ k: 'table', ...tableOf(x) }); return; }
      if (x.matches('.rp-heat')) { add({ k: 'heat' }); return; }
      if (x.matches('.rp-site-card')) { const last = out[out.length - 1], c = { t: one('h4', x), b: $('.kpg-badge', x) && { t: one('.kpg-badge', x), ok: $('.kpg-badge', x).classList.contains('good') }, v: one('.big', x), d: deltaOf($('.big', x).nextElementSibling), n: one('.big + div .rp-note', x), p: $('.rp-share i', x) ? parseFloat($('.rp-share i', x).style.width) / 100 : 0, s: one('.rp-share', x), vs: $('.rp-vs', x) && { t: one('.rp-vs > span', x), d: deltaOf($('.rp-vs', x)) }, L: $$('dt', x).map((q) => [T(q), T(q.nextElementSibling)]), all: x.classList.contains('total') }; if (last && last.k === 'sites') last.L.push(c); else add({ k: 'sites', L: [c] }); return; }
      if (x.matches('.kt-plot')) { const ax = x.parentElement.querySelector('.kt-axis'); add({ k: 'cols', L: $$('.kt-col', x).map((c, i) => ({ v: one('b', c), p: $('i', c) ? parseFloat((/\* ([\d.]+)\)/.exec($('i', c).getAttribute('style')) || [])[1]) || 0 : 0, over: c.classList.contains('over'), tip: c.title, l: ax ? T(ax.children[i]) : '' })) }); return; }
      if (x.matches('.kt-goal')) { add({ k: 'pick', t: one('span', x), L: $$('button', x).map((b) => ({ t: T(b), on: b.classList.contains('on'), a: b.dataset.action, g: b.dataset.arg })) }); return; }
      if (x.matches('.kt-row')) { const last = out[out.length - 1], r = { n: one('.nm', x), v: one('b', x), s: one('small:not(.r)', x), r: one('small.r', x) }; if (last && last.k === 'rows' && !head) last.L.push(r); else add({ k: 'rows', L: [r] }); return; }
      /* prepared, then waiting for its rider: two lengths of one line */
      if (x.matches('.kt-ch')) { const last = out[out.length - 1], q = (s) => (parseFloat(($(s, x) || { style: {} }).style.width) || 0) / 100, r = { n: one('div:first-child b', x), s: one('div:first-child small', x), t: one('.tl small', x).replace(/ · /g, ', '), v: one('.val b', x), r: one('.val small', x), a: q('.bar .p'), b: q('.bar .w') }; if (last && last.k === 'waits' && !head) last.L.push(r); else add({ k: 'waits', L: [r] }); return; }
      if (x.matches('.ms-hero')) { add({ k: 'big', v: one('b', x), s: one('span', x) }); return; }
      if (x.matches('dl')) { add({ k: 'steps', L: $$('dt', x).map((q) => { const p = q.parentElement; return { l: T(q), v: T(q.nextElementSibling), m: p.classList.contains('is-total') ? 'total' : p.classList.contains('is-sub') ? 'sub' : '', p: p === x ? '' : one('p', p) }; }) }); return; }
      if (x.matches('ul,ol')) { add({ k: 'says', L: $$(':scope > li', x).map(T) }); return; }
      if (x.matches('button,a[href]')) { add({ k: 'act', e: x, t: T(x) }); return; }
      if (x.matches('.kt-key')) { add({ k: 'key', L: [...x.children].map((q) => T(q)) }); return; }
      if (x.matches('p,small') || [...x.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) { if (head && !head.s && !x.matches('.rp-note')) head.s = T(x); else if (T(x)) add({ k: 'note', t: T(x) }); return; }
      walk(x);
    }); if (head && e.matches('section')) { out.push({ k: 'none', h: head }); head = null; } })(rootEl); return out;
  }
  function tableOf(t) {
    const hs = $$('thead th', t).map(T), rows = $$('tbody tr', t).map((r) => { const cells = [...r.children].map((c) => { const s = $('small', c), z = deltaOf(c), b = $('.kpg-badge', c), bar = $('.rp-share i', c); let v = T(c); if (s) v = v.slice(0, v.length - T(s).length).trim(); if (b) v = v.replace(T(b), '').trim(); return { v, s: s ? T(s) : '', c: z ? z.c : '', b: b ? T(b) : '', p: bar ? parseFloat(bar.style.width) / 100 : null, key: c.classList.contains('k'), span: +c.getAttribute('colspan') || 1 }; }); return { m: r.classList.contains('tot') ? 'total' : r.classList.contains('rec') ? 'sub' : '', cells }; });
    /* a cell that spans two columns leaves the second one empty */
    rows.forEach((r) => { r.cells = r.cells.flatMap((c) => [c, ...Array.from({ length: c.span - 1 }, () => ({ v: '', s: '', c: '', b: '', p: null }))]); });
    const plain = rows.filter((r) => !r.m), share = hs.findIndex((_, i) => plain.some((r) => r.cells[i] && r.cells[i].p != null)); let key = hs.findIndex((_, i) => rows.some((r) => r.cells[i] && r.cells[i].key)); if (key < 0) key = Math.min(1, hs.length - 1);
    if (share > 0) plain.forEach((r) => { r.p = r.cells[share] ? r.cells[share].p : 0; }); return { hs, rows, share, key };
  }

  /* ── drawing it ── */
  const h3 = (h) => (h ? `<header class="ns-h" data-r><div><h3>${esc(h.t)}</h3>${h.s ? `<p>${esc(h.s)}</p>` : ''}</div></header>` : ''), acts = (e) => [...e.attributes].filter((a) => /^(data-|href|target|rel)/.test(a.name)).map((a) => `${a.name}="${esc(a.value)}"`).join(' ');
  const photo = (n) => { const P = window.KiwiSkyPages.rapport; return P && P.photo ? P.photo(n) : ''; };
  const D = {
    figs: (b) => `<div class="rs-figs${b.L.length > 4 ? ' many' : b.L.length === 4 ? (b.L.every((x) => String(x.v).length < 8) ? ' f4' : ' f2') : ''}">${b.L.map((x) => { const m = !x.u && /^(.*\d)\s+(min|s|h|دقيقة|د|ث)$/.exec(x.v); return m ? { ...x, v: m[1], u: m[2] } : x; }).map((x) => `<div><span>${esc(x.l)}</span><p><b>${fig(x.v)}</b><i>${esc(x.u)}</i></p><small>${x.d ? `<em class="${x.d.c}">${fig(x.d.t)}</em>` : ''}${esc(x.n)}</small></div>`).join('')}</div>`,
    big: (b) => { const m = /^(.*\d)\s*(\D+)$/.exec(b.v) || [0, b.v, '']; return `<div class="rs-big"><p><b class="${b.c || ''}">${fig(m[1])}</b><i>${esc(m[2])}</i></p>${b.s ? `<span>${esc(b.s)}</span>` : ''}</div>`; },
    /* what something is made of: one body in as many shades as there are parts, then each part by its name */
    worth: (b) => `<div class="rs-wo">${b.bar ? `<div data-grow>${b.L.map((x) => `<i style="--p:${x.p};--o:${x.o}"></i>`).join('')}</div>` : ''}<ul>${b.L.map((x) => { const m = /^(.*\d)\s*(\D+)$/.exec(x.v) || [0, x.v, '']; return `<li>${b.bar ? `<i style="--o:${x.o}"></i>` : ''}<span><b>${esc(x.n)}</b><small>${esc(x.s)}</small></span><b>${fig(m[1])}<i>${esc(m[2])}</i></b></li>`; }).join('')}</ul></div>`,
    flow: () => '<div data-live="flow"></div>',
    note: (b) => `<p class="rs-note">${esc(b.t)}</p>`,
    none: () => '',
    waits: (b) => `<ul class="rs-q">${b.L.map((x) => `<li><div><b>${esc(x.n)}</b><span>${esc(x.s)}</span></div><div><i style="--a:${x.a};--b:${x.b}" data-grow><u></u><u></u></i><span>${esc(x.t)}</span></div><div><b>${fig(x.v)}</b><span>${esc(x.r)}</span></div></li>`).join('')}</ul>`,
    key: (b) => `<p class="rs-key">${b.L.map((t, i) => `<span>${i < 2 ? `<i class="${i ? 'on' : ''}"></i>` : ''}${esc(t)}</span>`).join('')}</p>`,
    more: (b) => `<details class="rs-d"><summary class="ns-l"><span>${esc(b.t)}</span></summary>${b.L.map((x) => D[x.k](x)).join('')}</details>`,
    says: (b) => `<ul class="rs-says">${b.L.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`,
    act: (b) => (b.e.matches('a') ? `<a class="ns-l" ${acts(b.e)}><span>${esc(b.t)}</span></a>` : `<button type="button" class="ns-l" ${acts(b.e)}><span>${esc(b.t)}</span></button>`),
    pick: (b) => `<div class="rs-pick"><span>${esc(b.t)}</span><div class="sk-mode op-per" data-lens-demo role="group" aria-label="${esc(b.t)}">${b.L.map((x) => `<button type="button" data-lens-item class="${x.on ? 'on' : ''}" aria-pressed="${x.on}" data-action="${esc(x.a)}" data-arg="${esc(x.g)}">${esc(x.t)}${x.n ? `<em>${esc(x.n)}</em>` : ''}</button>`).join('')}</div></div>`,
    fx: (b) => `<div class="rs-fx">${b.st.length ? `<p>${b.st.map((x) => `<span>${esc(x.t)}${x.d ? ` <em class="${x.d.c}">${fig(x.d.t)}</em>` : ''}</span>`).join('')}</p>` : ''}${b.c ? `<div class="c"><span>${esc(b.c.l)}</span><p>${b.c.L.map((n) => `<b>${esc(n)}</b>`).join('<i>+</i>')}</p><span>${esc(b.c.n)}</span></div>` : ''}<div class="g">${b.S.map((s) => `<section><h4>${esc(s.t)}</h4>${s.L.map((x) => `<div class="${x.c}"><i style="--p:${x.p}" data-grow></i><span>${esc(x.n)}</span><b>${fig(x.v)}</b><small>${esc(x.s)}</small></div>`).join('')}${s.m ? `<p>${esc(s.m)}</p>` : ''}</section>`).join('')}</div></div>`,
    steps: (b) => `<div class="rs-steps">${b.L.map((x) => `<div class="${x.m}"><span>${esc(x.l)}</span><b>${fig(x.v)}</b>${x.p ? `<small>${esc(x.p)}</small>` : ''}</div>`).join('')}</div>`,
    rows: (b) => `<ul class="rs-rows">${b.L.map((x) => { const u = photo(x.n); return `<li>${u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">` : ''}<div><b>${esc(x.n)}</b><span>${esc(x.s)}</span></div><div><b>${fig(x.v)}</b><span>${esc(x.r)}</span></div></li>`; }).join('')}</ul>`,
    cols: (b) => { const top = Math.max(...b.L.map((x) => x.p)); return `<div class="rs-c">${b.L.map((x) => `<div data-tip="${esc(x.tip)}"${x.over ? ' class="over"' : x.p === top ? ' class="top"' : ''}><b>${esc(x.v)}</b><i style="--h:${x.p}" data-up></i><small>${esc(x.l)}</small></div>`).join('')}</div>`; },
    table: (b) => { const n = b.hs.length, cols = b.hs.map((_, i) => i).filter((i) => i && i !== b.share), wide = cols.length; return `<div class="rs-t" role="table" style="--n:${wide}"><div class="rs-th" role="row">${[0, ...cols].map((i) => `<span role="columnheader">${esc(b.hs[i])}</span>`).join('')}</div>${b.rows.map((r) => { const c = r.cells, u = r.m ? '' : photo(c[0].v), cell = (i) => { const x = c[i] || { v: '' }; return `<span role="cell" style="order:${i}" class="${i === b.key ? 'k' : 'o'}${x.c}" data-l="${esc(b.hs[i] || '')}"${/^(–?|0([\s\u00a0\u202f]*(MAD|درهم))?|=)$/.test(x.v) || i !== b.key && x.v === (c[b.key] || {}).v ? ' data-no' : ''}><bdi>${esc(x.v)}</bdi>${x.s ? `<small>${esc(x.s)}</small>` : ''}</span>`; }; return `<div class="rs-r ${r.m}" role="row">${r.p != null ? `<i style="--p:${Math.max(0, r.p).toFixed(4)}" data-grow></i>` : ''}<span role="cell" class="n">${u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">` : ''}<span>${esc(c[0].v)}${c[0].b ? `<em>${esc(c[0].b)}</em>` : ''}${c[0].s || r.p != null ? `<small>${esc([c[0].s, r.p != null ? c[b.share].v : ''].filter(Boolean).join(', '))}</small>` : ''}</span></span>${cell(b.key)}<div class="w">${cols.filter((i) => i !== b.key).map(cell).join('')}</div></div>`; }).join('')}</div>`; },
    sites: (b) => `<div class="rs-s">${b.L.map((x) => `<article${x.all ? ' class="all"' : ''} data-r><h4>${esc(x.t)}${x.b ? `<em${x.b.ok ? ' class="ok"' : ''}>${esc(x.b.t)}</em>` : ''}</h4><p class="v">${fig(x.v)}</p><p>${x.d ? `<b class="${x.d.c}">${fig(x.d.t)}</b> ` : ''}${esc(x.n)}</p>${x.p ? `<i class="bar"><i style="--p:${x.p}" data-grow></i></i><p>${esc(x.s)}</p>` : ''}${x.vs && x.vs.d ? `<p>${esc(x.vs.t)} <b class="${x.vs.d.c}">${fig(x.vs.d.t)}</b></p>` : ''}<div class="rs-steps">${x.L.map(([l, v]) => `<div><span>${esc(l)}</span><b>${fig(v)}</b></div>`).join('')}</div></article>`).join('')}</div>`,
    raw: (b) => `<div class="rs-raw">${b.e.outerHTML}</div>`,
    chart: () => '<div data-live="chart"></div>', heat: () => heat(M.d)
  };
  /* the week, hour by hour: the bigger the dot, the more was sold */
  function heat(d) {
    const v = V(), avg = d.grid.map((r, i) => r.map((x) => (d.occurrences[i] ? x / d.occurrences[i] : 0))), max = Math.max(1, ...avg.flat()), hrs = Array.from({ length: 24 }, (_, i) => (5 + i) % 24), used = hrs.filter((h) => avg.some((r) => r[h] > 0)), a = hrs.indexOf(used[0]), z = hrs.indexOf(used[used.length - 1]), H2 = hrs.slice(a, z + 1), name = (i, o) => new Date(Date.UTC(2026, 0, 5 + i)).toLocaleDateString(lang() === 'en' ? 'en-GB' : lang() === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR', { weekday: o, timeZone: 'UTC' });
    return `<div class="rs-w" style="--c:${H2.length}"><span></span>${H2.map((h) => `<small>${h}</small>`).join('')}${avg.map((r, i) => (!d.occurrences[i] ? '' : `<b>${esc(name(i, 'short'))}</b>${H2.map((h) => `<i data-tip="${esc(w('avg', { d: name(i, 'long'), h, v: v.mad0(r[h]) }))}"${d.peak && d.peak.weekday === i && d.peak.hour === h ? ' class="top"' : ''}><u style="--s:${r[h] > 0 ? Math.max(.14, Math.sqrt(r[h] / max)).toFixed(3) : 0}" data-pop></u></i>`).join('')}`)).join('')}</div>`;
  }

  function draw(turned) {
    const box = document.createElement('div'); box.innerHTML = M.lede; const [say, when, badge] = ['p', 'small', '.kpg-badge'].map((q) => one(q, box)); if (say || M.loading) el.say.textContent = say; el.when.textContent = arc(when.replace(badge, '').replace(/ · /g, ', ').trim()); el.when.hidden = !el.when.textContent; const wa = $('a[href]', box); el.share.hidden = !wa; if (wa) el.share.href = wa.getAttribute('href');
    host.classList.toggle('waits', M.loading); ['csv', 'print'].forEach((k) => { $(`[data-x=${k}]`, host).disabled = !M.d; });
    const ks = M.reports.map((r) => r.id + r.t).join(); if (el.nav.dataset.k !== ks) { el.nav.dataset.k = ks; el.nav.innerHTML = M.reports.map((r) => `<button type="button" data-kind="${r.id}">${V().ic(r.icon)}<span>${esc(r.t)}</span></button>`).join(''); }
    $$('button', el.nav).forEach((b) => { const is = b.dataset.kind === M.report; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); });
    const ps = M.presets.map((r) => r.t).join(); if (el.per.dataset.k !== ps) { el.per.dataset.k = ps; el.per.innerHTML = M.presets.map((r) => `<button type="button" data-lens-item data-per="${r.id}">${esc(r.t.replace('…', ''))}</button>`).join(''); } $$('button', el.per).forEach((b) => { const is = b.dataset.per === M.preset; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); }); host.dispatchEvent(new Event('kw:drawn', { bubbles: true }));
    el.site.hidden = !(M.multi && M.report !== 'sites'); if (M.multi) $('span', el.site).textContent = where().find((s) => s.id === M.site)?.t || M.name;
    if (M.loading && M.html === '') return;
    box.innerHTML = M.html; const L = blocks(box), S = [], held = $('.rg', el.body), roll = el.body.closest('.sk-in'), y0 = held && trailing() ? held.getBoundingClientRect().top : null; let cur = null; L.forEach((b) => { if (!cur || b.h || b.k === 'figs' || b.k === 'raw' || b.k === 'sites' || b.k === 'flow' || b.k === 'pick') { cur = { h: b.h, k: b.k, L: [] }; S.push(cur); } cur.L.push(b); }); S.forEach((s) => { if (s.L.some((b) => b.k === 'worth')) s.L.sort((a, b) => (a.k === 'act') - (b.k === 'act')); });
    el.body.innerHTML = S.map((s) => `<section class="rs-sec ${s.k}">${h3(s.h)}${s.L.map((b) => D[b.k](b)).join('')}</section>`).join('') + (M.report === 'summary' && M.d ? `<section class="rs-sec"><header class="ns-h" data-r><div><h3>${esc(w('others'))}</h3></div></header><div class="rs-more">${M.others.map((o) => `<button type="button" data-action="rp-open" data-arg="${o.id}"${o.id === 'z' ? ' data-to="rapport"' : ''}><b>${esc(o.t)}</b><span>${esc(o.d)}</span>${icon('go')}</button>`).join('')}</div></section>` : '');
    /* the drawings that live on: put back where they belong, they carry on from where they were */
    $$('[data-live]', el.body).forEach((q) => { const sec = q.closest('.rs-sec'); if (q.dataset.live === 'flow') money().put(q, L.find((b) => b.k === 'flow').m); else chart().put(q, M); sec.dataset.alive = ''; if (!sec.children[1]) sec.remove(); }); if (y0 != null && roll && held.isConnected) roll.scrollTop += held.getBoundingClientRect().top - y0;
    if (first || calm.matches || !g()) { first = false; return; } const K = [el.say, ...el.body.children]; if (turned) g().fromTo(K, { opacity: 0, y: 34 }, { opacity: 1, y: 0, duration: .75, stagger: .05, ease: 'expo.out', clearProps: 'transform,opacity' }); else g().fromTo([...el.body.children].filter((q) => q.dataset.alive == null), { opacity: .25 }, { opacity: 1, duration: .4, clearProps: 'opacity' }); grow();
  }
  const trailing = () => chart().trail > 0;
  function grow() { if (calm.matches || !g()) return; const near = (s, n) => $$(s, el.body).slice(0, n), u = near('[data-up]', 130), q = near('[data-grow]', 30), d = near('[data-pop]', 170); if (u.length) g().fromTo(u, { scaleY: 0 }, { scaleY: 1, duration: .9, stagger: { amount: .32 }, ease: 'elastic.out(1,.74)', clearProps: 'transform' }); if (q.length) g().fromTo(q, { scaleX: 0 }, { scaleX: 1, duration: .9, stagger: .02, ease: 'expo.out', clearProps: 'transform' }); if (d.length) g().fromTo(d, { scale: 0 }, { scale: 1, duration: .7, stagger: { amount: .4 }, ease: 'back.out(1.6)', clearProps: 'transform' }); }

  function mount(h) {
    host = h; h.innerHTML = `<div class="op-top"><a class="ns-l" target="_blank" rel="noopener noreferrer" data-x="share" hidden>${icon('share')}<span></span></a><button type="button" class="ns-l" data-x="csv">${icon('csv')}<span></span></button><button type="button" class="ns-l k" data-x="print">${icon('print')}<span></span></button></div>
      <nav class="rs-nav"></nav><div class="op-bar"><div class="sk-mode op-per rs-per" data-lens-demo role="group"></div><button type="button" class="rs-site" aria-haspopup="menu" hidden><span></span>${icon('down')}</button></div><p class="rs-say" aria-live="polite"></p><p class="rs-when"></p><div class="rs-body"></div>`;
    el = { nav: $('.rs-nav', h), per: $('.rs-per', h), site: $('.rs-site', h), say: $('.rs-say', h), when: $('.rs-when', h), body: $('.rs-body', h), share: $('[data-x=share]', h) }; words();
    h.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !M) return; const q = b.dataset, r = (b._by || b).getBoundingClientRect(); if (b === el.site) { window.Kiwi.menu(b, where().map((s) => ({ label: s.t, active: s.id === M.site, onClick: () => M.pick(s.id) }))); return; } if (q.x === 'csv') H()['rp-csv'](b); else if (q.x === 'print') H()['rp-print'](); else if (q.kind) { window.KiwiSky.ripple(r.left + r.width / 2, r.top + 20, .6); H()['rp-tab'](null, q.kind); } else if (q.per === 'personnalise') Hm().calendar(b); else if (q.per) H()['rp-range'](null, q.per); });
    const follow = (r) => { if (on && M && r === 'personnalise') M.again(); }; follow.page = true; window.KiwiDateRange.subscribe(follow);
    h.addEventListener('pointerover', (e) => { const c = e.target.closest('[data-tip]'), s = c && c.closest('.rs-sec'), p = s && $('.ns-h', s); $$('.rs-sec .ns-h p', h).forEach((x) => { if (x._t != null && (!p || x !== $('p', p))) x.textContent = x._t; }); if (!p) return; let q = $('p', p); if (!q) { q = document.createElement('p'); $('div', p).append(q); } if (q._t == null) q._t = q.textContent; q.textContent = c.dataset.tip; });
    addEventListener('kiwi:langchange', () => { words(); if (on) { sig = ''; ask(); } });
  }
  function words() { if (!host) return; ['csv', 'print', 'share'].forEach((k) => { $(`[data-x=${k}] span`, host).textContent = w(k); $(`[data-x=${k}]`, host).setAttribute('aria-label', w(k)); }); el.nav.setAttribute('aria-label', w('kinds')); el.per.setAttribute('aria-label', w('per')); el.site.setAttribute('aria-label', w('site')); }
  const where = () => [...M.sites.map((s) => ({ id: s.merchant, t: s.name })), { id: 'all', t: w('all') }];
  const ask = () => { const f = H()['nav-reports']; (f.shipped || f)(); };
  /* the shops side by side: asked for by the list of shops */
  const sites = () => H()['reports-sites']();
  Object.assign(window.KiwiSkyPages, { reports: {
    title: () => ($('.sidebar [data-nav="reports"] span') || {}).textContent || 'Rapports', mount, get quiet() { return quiet; },
    prepare() { if (!on) { quiet = true; ask(); } },
    enter(x) { on = true; sig = ''; first = true; chart().again(); money().again(); const m = ahead; ahead = null; if (x && x.report === 'sites') sites(); else if (typeof x === 'string') { ask(); H()['rp-tab'](x); } else if (m && !m.loading) take(m); else ask(); if (window.KiwiReportTickets && window.KiwiHomeChannels.demo()) window.KiwiReportTickets.warm(window.KiwiVenue.getVenue(), 730, () => !on); if (!g() || calm.matches) return; el.say.style.transition = 'none'; /* its own fade would let it be seen before its turn */ g().fromTo([$('.op-top', host), el.nav, ...$('.op-bar', host).children, el.say, el.when, ...el.body.children], { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: .85, stagger: .045, ease: 'expo.out', clearProps: 'transform,opacity,transition' }); setTimeout(() => { if (on) grow(); }, 200); },
    ask(x) { if (x && x.report === 'sites') sites(); }, leave() { on = quiet = false; }, back: () => money().back(), get state() { return M; }
  } });
})();
