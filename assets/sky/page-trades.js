/* Kiwi · the pages that belong to one trade, under the living sky: the hotel, the shop.
 * live.js reads today's page; this file says how a room, a stay, a night or a week is drawn. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$, T, one, own, at, act, badge, pct } = L.api, esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const plain = (t) => String(t).replace(/([\d\u00a0 ])([.,]00)(?!\d)/g, '$1'), fig = (t) => `<bdi dir="${/[\u0600-\u06ff]/.test(t) ? 'auto' : 'ltr'}">${esc(plain(t))}</bdi>`, cut = (t) => { const m = /^(.*\d)\s*(MAD|DH|درهم|%)(.*)$/.exec(plain(t)); return m ? `${fig(m[1])}<em>${esc(m[2] + m[3])}</em>` : fig(t); };
  const D = () => window.KiwiSkyDrawing.D, tip = (t) => (t ? ` data-tip="${esc(t)}"` : ''), says = (t) => esc(t).replace(/ · /g, ', ');

  /* ── the rooms, floor by floor: what is asked of each is its colour ── */
  L.kind('.hx-rk', (e) => {
    const K = {}; $$('.hx-rk-legend>span', e).forEach((s) => { const i = $('i', s), c = i ? [...i.classList].find((x) => x.startsWith('st-')) || '' : '', t = one('i', s); K[c + t] = T(s).replace(t, '').trim(); });
    return { k: 'rooms', F: $$('.hx-rk-col', e).map((c) => ({ t: one('.hx-rk-head b', c), n: one('.hx-rk-head small', c), L: $$('.hx-rk-row', c).map((r) => { const l = one('.lt', r), st = [...r.classList].find((x) => x.startsWith('st-')) || '', word = K[st + l] || K[st] || K[''] || ''; return { no: one('.no', r), st: st.slice(3) + (l === 'D' || r.matches('.dep') ? ' dep' : ''), w: word, g: one('[data-hx-rack-guest]', r), x: !!$('.ex', r), i: at(r) }; }) })) };
  }, { rooms: (b) => b.F.map((f) => `<header class="ns-h"><div><h3>${says(f.t)}<small>${esc(f.n)}</small></h3></div></header><div class="pg-rooms">${f.L.map((r) => `<button type="button" class="${esc(r.st)}" data-i="${r.i}" data-key="${esc(r.no)}" aria-label="${esc([r.no, r.w, r.g].filter(Boolean).join(', '))}"><b>${esc(r.no)}</b>${r.x ? '<i></i>' : ''}<span>${esc(r.g || r.w)}</span>${r.g ? `<small>${esc(r.w)}</small>` : ''}</button>`).join('')}</div>`).join('') });
  /* the plan by floor, one card for each room, is the same drawing */
  L.kind('.hx-room-compact-hint', (e) => ({ k: 'note', t: T(e) }));

  /* ── days across, rooms or promotions down, and what fills them ── */
  const width = (e) => { const m = /([\d.]+)%/.exec(e.style.width || ''); return m ? +m[1] / 100 : 0; };
  L.kind('.hx-cu-tape-scroll', (e) => ({ k: 'time', D: $$('.hx-cu-date-days>div', e).map((d) => ({ a: one('b', d), b: one('span', d), now: d.matches('.today') })),
    R: $$('.hx-cu-tape-row', e).map((r) => ({ no: one('.hx-cu-room b', r), t: one('.hx-cu-room span', r), L: $$('.hx-cu-stay', r).map((s) => ({ x: pct(s, 'left') || 0, w: width(s), t: one('b', s), s: one('span', s), tip: s.title, c: (/src-direct|src-walkin/.test(s.className) ? 'own' : '') + (/status-(out|done|checked_out)/.test(s.className) ? ' was' : ''), i: at(s) })) })),
    foot: (() => { const o = $('.hx-cu-occupancy', e); return o ? { t: one('.hx-cu-room b', o), s: one('.hx-cu-room span', o), L: $$(':scope>div:last-child>div', o).map((d) => ({ p: parseFloat(one('b', d)) / 100 || 0, v: one('b', d), n: one('span', d), tip: d.title })) } : null; })() }), {
    time: (b) => `<div class="pg-time" style="--n:${b.D.length}"><div class="h"><span></span><div>${b.D.map((d) => `<span class="${d.now ? 'now' : ''}"><small>${esc(d.a)}</small><b>${esc(d.b)}</b></span>`).join('')}</div></div>${b.R.map((r) => `<div class="r" data-key="${esc((r.no || '') + r.t)}"><span>${r.no ? `<b>${esc(r.no)}</b><small>${says(r.t)}</small>` : `<b class="t">${says(r.t)}</b>`}</span><div>${b.D.map((d) => `<i class="${d.now ? 'now' : ''}"></i>`).join('')}${r.L.map((s) => `<button type="button" class="${s.c}" data-i="${s.i}" data-key="${esc(s.t + s.x)}" style="--x:${s.x.toFixed(4)};--w:${s.w.toFixed(4)}" data-grow${tip(s.tip)}><b>${s.fig ? cut(s.t) : esc(s.t)}</b>${s.s && s.w > .12 ? `<small>${esc(s.s)}</small>` : ''}</button>`).join('')}${r.no2 ? `<em>${esc(r.no2)}</em>` : ''}</div></div>`).join('')}${b.foot ? `<div class="f"><span><b class="t">${esc(b.foot.t)}</b><small>${esc(b.foot.s)}</small></span><div>${b.foot.L.map((q) => `<span${tip(q.tip)}><i style="--h:${q.p}" data-up></i><small>${esc(q.v.replace(/\s*%/, ''))}<em>%</em></small></span>`).join('')}</div></div>` : ''}</div>`
  });
  const grid = (s) => { const m = /(\d+)\s*\/\s*(\d+)/.exec(s.style.gridColumn || '') || []; return [+m[1] || 2, +m[2] || (+m[1] || 1) + 1]; };
  L.kind('.bpd-wk', (e) => { const N = $$('.bpd-wk-day', e), n = N.length || 7; return { k: 'time', D: N.map((d) => ({ a: one('small', d), b: one('b', d), now: d.matches('.today') })), R: $$('.bpd-wk-name', e).map((r) => { const y = r.style.gridRow, me = $$('.bpd-wk-bar,.bpd-wk-none', e).filter((q) => q.style.gridRow === y), v = me.find((q) => q.matches('.bpd-wk-none')); return { t: T(r), no2: v ? T(v) : '', L: me.filter((q) => q !== v).map((q) => { const [a, z] = grid(q); return { x: (a - 2) / n, w: (z - a) / n, t: one('b', q) || T(q), fig: true, s: '', c: q.matches('.live') ? 'own' : '', i: at(q) }; }) }; }) }; });

  /* ── nights, one bar each ── */
  const nights = (x) => { const K = [...x.children]; return K.length >= 7 && K.every((c) => $('[style*="height"]', c)) ? K : null; };
  L.kind('[style*="display:flex"][style*="align-items:flex-end"],[style*="repeat(14"]', (e) => { const K = nights(e); if (!K) return undefined; const px = K.map((c) => { const m = /(\d+)\D+?(\d+)\s*$/.exec((c.title || '').split('·').pop()), h = $$('[style*="height"]', c).map((q) => q.style.height).find((q) => /%/.test(q)); return m ? +m[1] / +m[2] : h ? parseFloat(h) / 100 : 0; });
    return { k: 'nights', L: K.map((c, n) => { const r = $('[style*="border-top"]', c), w = [...c.children].map(T).filter(Boolean), l = w[w.length - 1] || '', m = (c.title || '').split('·'); return { l: l.replace(/\/\d+$/, ''), v: w.length > 1 ? w[0] : px[n] ? String((/\d+/.exec(m[1] || '') || [''])[0]) : '', p: px[n], r: r ? parseFloat(r.style.bottom) / 100 : null, tip: (c.title || (r ? w[0] + ', ' + r.title : '')).replace(/ · /g, ', ') }; }) }; }, {
    nights: (b) => { const top = Math.max(...b.L.map((x) => Math.max(x.p, x.r || 0)), .01), m = Math.max(...b.L.map((x) => x.p)), q = b.L.length > 16; return `<div class="pg-nights${q ? ' many' : ''}" data-says style="--n:${b.L.length}">${b.L.map((x) => `<span class="${x.p === m && m ? 'top' : ''}${x.p ? '' : ' no'}"${tip(x.tip)}><b>${x.v ? fig(x.v.replace(/\s*%$/, '')) : ''}</b><em><i style="--h:${(x.p / top).toFixed(3)}" data-up></i>${x.r != null ? `<u style="--h:${(x.r / top).toFixed(3)}"></u>` : ''}</em><small>${esc(x.l).replace(/^(\D+)\s/, '$1<br>')}</small></span>`).join('')}</div><p class="lv-tip pg-under">&nbsp;</p>`; }
  });

  /* so many of something, day by day */
  const PER = /^(.+?)\s*:\s*([\d.,]+)\s+(.+)$/;
  L.kind('.hx-content .kpg-card>div', (e) => { const K = [...e.children]; if (K.length < 4 || !K.every((c) => c.localName === 'span' && PER.test(T(c)))) return undefined; return { k: 'strip', L: K.map((c) => { const m = PER.exec(T(c)); return { l: m[1], v: m[2], u: m[3] }; }) }; }, { strip: (b) => `<div class="pg-strip">${b.L.map((x) => `<span><small>${esc(x.l)}</small><b>${fig(x.v)}</b><small>${esc(x.u)}</small></span>`).join('')}</div>` });

  /* ── one figure, moved by hand ── */
  L.kind('.hx-baserate', (e) => { const B = $$('button', e), v = $('.hx-baserate-v', e); return { k: 'dial', v: own(v), u: one('span', v), a: act(B[0]), z: act(B[1]) }; }, { dial: (b) => `<div class="pg-dial"><button type="button" data-i="${b.a.i}"><b>${fig(b.a.t)}</b></button><p><b data-roll="${esc(plain(b.v))}"></b><span>${esc(b.u)}</span></p><button type="button" data-i="${b.z.i}"><b>${fig(b.z.t)}</b></button></div>` });
  L.kind('.hx-exc-row', (e, a) => { const m = $('.hx-exc-meta', e); return { k: 'rows', L: [{ no: one('b', m), t: own(m).replace(/^·\s*/, ''), s: [one('span', m).replace(/^\(|\)$/g, '')].filter(Boolean), n: [], b: $$('.kpg-badge', e).map(badge), f: [], acts: $$('button', e).filter(a.shown).map(act) }] }; });
  L.kind('.hx-econ-unit', (e, a) => ({ k: 'rows', L: [{ t: one('.kind', e), s: [], n: [], b: [], acts: $$(':scope>button', e).filter(a.shown).map(act), f: a.fields(e).map(a.field).map((f) => (f.k === 'check' ? { ...f, l: T($('label', e)) } : f)) }] }));
  L.kind('.hx-econ-terminal', (e, a) => ({ k: 'rows', L: [{ t: one('label span', e), s: [], n: [], b: [], acts: $$(':scope>button', e).filter(a.shown).map(act), f: a.fields(e).map(a.field) }] }));

  /* ── the shop: its families, its colours, what customers owe ── */
  L.kind('.bqcv-grid', (e, a) => ({ k: 'fams', L: $$('.bqcv-card', e).filter(a.shown).map((c) => { const q = $('.bqcv-tile', c), p = T($('p', c)).split(' · '); return { t: one('h3', c), s: p[0], v: p[1] || '', p: pct($('.bqcv-meter i', c)) || 0, c: getComputedStyle(c).getPropertyValue('--c').trim(), i: q ? at(q) : '', l: q ? q.getAttribute('aria-label') || q.title || '' : '', acts: $$('.bqcv-acts button', c).map(act) }; }) }), {
    fams: (b) => `<div class="pg-fams">${b.L.map((x) => `<article data-key="${esc(x.t)}" style="--c:${esc(x.c)};--p:${x.p}"><header><button type="button" data-i="${x.i}" aria-label="${esc(x.l || x.t)}"></button><span class="lv-do">${x.acts.map((q) => D().act({ ...q, only: true })).join('')}</span></header><strong>${cut(x.v)}</strong><h4>${esc(x.t)}</h4><p>${says(x.s)}</p><i data-grow></i></article>`).join('')}</div>`
  });
  L.kind('.kpg-chips.bqx-cfilter', (e, a) => ({ k: 'dye', t: one('.bqx-cfilter-l', e), L: $$('.kc-sw', e).filter(a.shown).map((q) => ({ c: q.style.backgroundColor, l: q.getAttribute('aria-label') || q.title || '', on: q.getAttribute('aria-pressed') === 'true' || q.matches('.on'), i: at(q) })) }), { dye: (b) => `<div class="pg-dye" role="group" aria-label="${esc(b.t)}">${b.L.map((x) => `<button type="button" data-i="${x.i}" aria-pressed="${x.on}" aria-label="${esc(x.l)}" title="${esc(x.l)}" style="--c:${esc(x.c)}"><i></i></button>`).join('')}</div>` });
  L.kind('.cb-age', (e) => { const g = e.nextElementSibling; return { k: 'split', acc: true, L: $$(':scope>div', g).map((d) => { const c = $('i', d).className.split(' ')[0], bar = c && $('.' + c, e); return { l: one('span', d), v: one('b', d), p: bar ? pct(bar) || 0 : 0 }; }) }; });
  L.kind('.cb-legend', () => null);
  L.kind('.ksp-money', (e) => ({ k: 'figs', L: $$('.ksp-blk', e).map((q) => { const v = $('.v', q), u = one('small', v); return { l: one('.k', q), v: own(v) || T(v), u, d: one('.s', q), c: '' }; }) }));
  L.kind('.rx-fraud', (e, a) => { const x = $('.tx', e), p = (x.innerText || x.textContent).split('\n').map((s) => s.trim()).filter(Boolean), n = one('b', x), f = $('input', e); return { k: 'rows', L: [{ t: n, s: [T(x).replace(n, '').trim()].filter(Boolean), n: [], b: [], acts: [], f: f ? [{ ...a.field(f), l: n }] : [], _: p.length && undefined }] }; });

  /* ── the pressing: what the counter takes in, and the rounds ── */
  L.kind('.pce-resultbar', () => null);
  L.kind('.pce-list', (e, a) => {
    const n = $('.pce-pages', e.parentElement), B = n ? $$('button', n) : [], c = one('.pce-resultbar>span', e.parentElement), out = [];
    out.push({ k: 'rows', L: $$('.pce-item', e).map((q) => { const s = $('.pce-summary', q), b = $('.pce-item-body', q), im = $('.pce-item-photo img', q); return { t: one('.pce-summary-copy b', s), s: [one('.pce-summary-copy small', s), one('.pce-summary-price small', s)].filter(Boolean), n: [one('.pce-summary-price b', s)], b: $$('.kpg-badge', s).map(badge), acts: [], f: [], img: im ? im.getAttribute('src') : '', ic: im ? '' : a.icon($('.pce-item-photo', q)), dim: q.matches('.is-hidden'), i: at(s), o: b ? [{ k: 'form', L: a.blocks([...b.children]) }] : null }; }) });
    if (!out[0].L.length) out[0] = { k: 'note', t: T(e) }; if (B.length > 1 && !(B[0].disabled && B[1].disabled)) out.push({ k: 'pager', t: c, a: at(B[0]), z: at(B[1]), ao: B[0].disabled, zo: B[1].disabled }); return out;
  });
  L.kind('.prd-round', (e, a) => {
    const h = $('.prd-round-head', e); return { k: 'rows', h: { t: one('b', h), s: one('small', h), b: $$('.kpg-badge', h).map(badge), acts: $$('a,button', h).filter(a.shown).map(act) },
      L: $$('.prd-stop', e).map((r) => { const p = $('p', r), M = $('a', p), tel = $('a[href^="tel:"]', r), br = p.innerHTML.split(/<br\s*\/?>/).map((h) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent; }), w = br[0].split(' · ').map((s) => s.trim()).filter((s) => s && s !== T(M)), done = $$('.prd-acts button', r).map(act); return { no: one('.prd-n', r), t: one('b', r), s: [one('.kpg-badge', r), ...w, br.slice(1).join(' ')].filter(Boolean), n: [], b: [], f: [], dim: r.matches('.is-done'), acts: [done[0], ...(M ? [act(M)] : []), ...(tel ? [act(tel)] : []), ...done.slice(1)] }; }) };
  });

  /* the shop's colours stand with its other choices */
  L.page('inventory', { bar: true, compose(M, a) { const O = [], d = L.api.take(M, 'dye'), B = M.bar.filter((b) => a.D[b.k]), t = B.filter((b) => b.k === 'track'), z = B.filter((b) => b.k !== 'track'); if (M.hero) O.push(a.hero(M.hero)); O.push(['tools', 'div', 'lv-tools lv-main pg-inv', [...t.map((b) => a.D.track(b)), d ? a.D.dye(d.b) : '', ...z.map((b) => a.D[b.k](b))].join('')]); M.L.forEach((b) => O.push(a.sec(b))); return O; } });
})();
