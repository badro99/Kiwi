/* Kiwi · what a hotel sells and what it leaves behind, under the living sky: a week of prices,
 * what each channel keeps for itself, a year of nights and its seasons.
 * live.js reads today's page; this file says how each of them is drawn. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$, T, one, own, at } = L.api, root = document.documentElement, esc = (s) => String(s == null ? '' : s).replace(/(\p{L})'(?=\p{L})/gu, '$1’').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const W = {
    fr: { tip: 'Kiwi conseille {v}', set: 'conseil appliqué', nights: 'Nuitées vendues', kept: '{v} pour le canal', was: '{v} il y a six mois' },
    en: { tip: 'Kiwi suggests {v}', set: 'suggestion applied', nights: 'Nights sold', kept: '{v} to the channel', was: '{v} six months ago' },
    ar: { tip: 'Kiwi يقترح {v}', set: 'طُبّق الاقتراح', nights: 'الليالي المباعة', kept: '{v} للقناة', was: '{v} قبل ستة أشهر' }
  }, w = (k, v) => (W[root.lang] || W.fr)[k].replace('{v}', v);
  const fig = (t) => `<bdi dir="${/[\u0600-\u06ff]/.test(t) ? 'auto' : 'ltr'}">${esc(t)}</bdi>`, cut = (t) => { const m = /^(.*\d)\s*(MAD|DH|درهم|%)(.*)$/.exec(window.KiwiSkyDrawing.plain(t)); return m ? `${fig(m[1])}<em>${fig(m[2] + m[3])}</em>` : fig(t); }, num = (t) => +String(t).replace(/[^\d]/g, '') || 0, CM = () => window.KiwiSkyDrawing.CM;
  const says = (t) => window.KiwiSkyDrawing.say(t), tip = (...a) => ` data-tip="${esc(a.filter(Boolean).join(CM()))}"`, MI = (n) => `<i class="lv-mi" style="--m:url(${new URL(`assets/icons/material/${n}.svg`, document.baseURI).href})"></i>`;
  /* a sentence keeps what it sets in bold */
  const rich = (e) => { let h = ''; for (const n of e.childNodes) h += n.nodeType === 3 ? esc(n.data) : n.nodeType === 1 ? (/^(b|strong)$/.test(n.localName) ? `<b>${esc(T(n))}</b>` : esc(T(n))) : ''; h = h.replace(/[ \n\r\t]+/g, ' ').replace(/(\d) (?=%|MAD|\d{3}\b)/g, '$1\u00a0').trim().replace(/^· /, ''); return h; }, way = (h) => (root.dir === 'rtl' && !/[\u0600-\u06ff]/.test(h) ? `<bdi dir="ltr">${h}</bdi>` : h);

  /* ── a week of prices: a night Kiwi would sell for more is warmer, and says for how much ── */
  /* who sleeps here tonight: the room, then the name */
  L.kind('.hx-inhouse', (e) => ({ k: 'asleep', L: [...e.children].map((r) => ({ no: one('b', r).replace(/^\D+/, ''), t: own(r) })) }), { asleep: (b) => `<div class="pg-in">${b.L.map((x) => `<p data-key="${esc(x.no)}"><b>${fig(x.no)}</b><span>${says(x.t)}</span></p>`).join('')}</div>` });
  L.kind('.hx-content .hx-hk', (e) => { const [n, s] = [...$('.hx-av+div', e).children]; return { k: 'rows', L: [{ av: one('.hx-av', e), t: T(n), s: T(s) ? T(s).split(' · ').map((x, i) => (i ? x.toLowerCase() : x)).join(', ').split('\n') : [], n: T(e.lastElementChild).split(' · '), b: [], f: [], acts: [] }] }; });
  L.kind('.hx-rates-wrap', (e) => {
    const g = $('.hx-rates', e), D = $$('.hd', g).slice(1).map((d) => { const m = /^(\D+?)\s*(\d+)/.exec(T(d)) || ['', T(d), '']; return { a: m[1], b: m[2], end: d.matches('.we') }; }), R = [];
    for (const c of g.children) { if (c.matches('.ty')) R.push({ t: T(c), L: [] }); else if (c.matches('.rc') && R.length) { const up = $('.ai.up', c); R[R.length - 1].L.push({ v: one('.base', c), up: up ? T(up).replace(/^\D+/, '') : '', ok: c.matches('.edited'), i: at(c) }); } }
    return R.length ? { k: 'rates', D, R } : undefined;
  }, { rates: (b) => `<div class="pg-rates" data-says style="--n:${b.D.length}"><div class="h" aria-hidden="true">${b.D.map((d, i) => `<span class="${i ? '' : 'now'}"><small>${esc(d.a)}</small><b>${esc(d.b)}</b></span>`).join('')}</div>${b.R.map((r) => `<div class="r" data-key="${esc(r.t)}"><h4>${esc(r.t)}</h4>${r.L.map((c, i) => { const d = b.D[i] || {}, s = c.up ? w('tip', c.up + ' MAD') : c.ok ? w('set') : ''; return `<button type="button" class="${c.ok ? 'set' : c.up ? 'hot' : ''}" data-key="${i}" data-i="${c.i}" style="--p:${c.up ? Math.min(1, (num(c.up) / num(c.v) - 1) / .2).toFixed(2) : 0}" aria-label="${esc([r.t, `${d.a} ${d.b}`, c.v + ' MAD', s].filter(Boolean).join(CM()))}"${tip(`${d.a} ${d.b}`, r.t, c.v + ' MAD', s)}><b>${fig(c.v)}</b>${c.up ? `<small>${MI('arrow_upward')}${fig(c.up)}</small>` : ''}</button>`; }).join('')}</div>`).join('')}<p class="lv-tip pg-under">&nbsp;</p></div>` });

  /* ── each channel is as long as what it brings in, and loses the end it keeps ── */
  L.kind('.hx-donut-wrap', (e) => {
    const R = $$('.hx-dlg>.r', e).filter((r) => $('.am', r)).map((r) => { const n = [...r.children].find((c) => c.localName === 'span' && !c.className && T(c)), s = n && $('div', n), q = T(s).split(' · '); return { t: n ? own(n) : '', s: q[0], v: q[1] || '', p: one('.pc', r), fee: one('.am', r) }; }), Z = R.filter((r) => r.p);
    return Z.length && Z.every((r) => r.v) ? { k: 'chan', L: Z, sum: R.find((r) => !r.p) || null } : undefined;
  }, { chan: (b) => { const top = Math.max(...b.L.map((x) => num(x.v)), 1); return `<div class="pg-chan">${b.L.map((x) => { const v = num(x.v), f = num(x.fee), [t, ...more] = x.t.split(' · '); return `<div class="${f ? '' : 'free'}" data-key="${esc(x.t)}"><p><b>${esc(t)}</b><small>${says([...more, x.s].join(' · '))}</small></p><div style="--w:${(v / top).toFixed(4)}" data-grow><i style="--g:${v - f}"><span>${cut(x.p)}</span></i>${f ? `<i class="bite" style="--g:${f}"></i>` : ''}</div><p class="e"><b>${cut(x.v)}</b><small class="${f ? 'dn' : 'up'}">${cut(x.fee)}</small></p></div>`; }).join('')}</div>`; } });

  /* ── what goes, or what could come back: one figure, then where it is ── */
  L.kind('.hx-bleed', (e) => ({ k: 'loss', t: one('.lbl', e), v: one('.big', e), s: $('.sub', e) ? rich($('.sub', e)) : '', L: $$('.hx-bleed-row', e).map((r) => { const d = r.firstElementChild, a = $('.am', r); return { t: own(d), s: one('.nt', d), v: T(a), c: a.matches('.up') ? 'gain' : a.matches('.dim') ? 'may' : 'gone' }; }) }), {
    loss: (b) => { const D = b.L.filter((x) => x.c === 'gone'), top = Math.max(...D.map((x) => num(x.v)), 1); return `<div class="pg-loss"><div class="a"><h3>${says(b.t)}</h3><strong>${cut(b.v)}</strong>${b.s ? `<p>${way(b.s)}</p>` : ''}</div><div class="b">${b.L.map((x) => `<div class="${x.c}" data-key="${esc(x.t)}"><p><b>${says(x.t)}</b><small>${says(x.s)}</small></p><strong>${cut(x.v)}</strong>${x.c === 'gone' ? `<i style="--w:${Math.max(.012, num(x.v) / top).toFixed(4)}" data-grow></i>` : ''}</div>`).join('')}</div></div>`; }
  });

  /* ── the share that comes by itself, month after month: today's page only gives it as a height ── */
  L.kind('.hx-content [style*="align-items:flex-end"][style*="height:80px"]', (e) => { const V = [...e.children].map((c) => { const q = $('[style*="height"]', c); return { l: T(c), v: q ? Math.round(parseFloat(q.style.height) / 2.6) : 0 }; }); return V.length ? { k: 'year', max: Math.max(...V.map((x) => x.v), 1), M: V.map((x) => ({ n: x.l, v: x.v })), E: [] } : undefined; });

  /* ── a year of nights: a season lights the months it is made of ── */
  const M3 = (t) => { const s = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return /^jui/.test(s) ? s.slice(0, 4) : s.slice(0, 3); }, MONTH = /janv?|f[ée]v|mars|avr|mai|juin|juil|ao[ûu]t|sept?|oct|nov|d[ée]c/gi;
  const season = (e) => { const [t, d = '', ...s] = T(e).split(' · '), m = (d.match(MONTH) || []).map(M3); return { t, d, s: s.join(', '), dip: e.matches('.dip'), a: m[0], z: m[m.length - 1] }; };
  L.kind('.hx-fc-wrap', (e) => {
    const X = $$('text[text-anchor=middle]', e), v = X.filter((t) => t.hasAttribute('font-weight')).map((t) => +t.textContent), m = X.filter((t) => !t.hasAttribute('font-weight')).map((t) => t.textContent), E = e.nextElementSibling ? $$('.hx-ev', e.nextElementSibling).map(season) : [];
    if (!m.length || m.length !== v.length) return undefined; const N = m.map(M3), f = (x) => N.indexOf(x); return { k: 'year', M: m.map((n, i) => ({ n, v: v[i] })), E: E.map((x) => ({ ...x, a: f(x.a), z: f(x.z) })) };
  }, { year: (b) => { const top = Math.max(...b.M.map((x) => x.v), 1); return `<div class="pg-year${b.max ? ' sm' : ''}"><div class="m" style="--n:${b.M.length}">${b.M.map((x) => `<span class="${x.v === top ? 'top' : ''}"><b>${fig(String(x.v))}<em>%</em></b><i style="--h:${(x.v / (b.max || 100)).toFixed(2)}" data-up></i><small>${esc(x.n)}</small></span>`).join('')}</div>${b.E.length ? `<div class="e">${b.E.map((x) => `<button type="button" class="${x.dip ? 'dip' : ''}" data-key="${esc(x.t)}" data-year="${x.a}-${x.z}" aria-pressed="false"><b>${esc(x.t)}</b><span>${says(x.d)}</span><small>${says(x.s)}</small></button>`).join('')}</div>` : ''}</div>`; } });
  L.kind('.hx-fc-wrap+div', () => null);
  const light = (y, b) => { const [a, z] = b ? b.dataset.year.split('-').map(Number) : []; y.classList.toggle('one', !!b); $$('.m>span', y).forEach((s, i) => s.classList.toggle('is', !!b && i >= a && i <= z)); }, kept = (y) => $('[data-year][aria-pressed=true]', y);
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('.pg-year [data-year]'); if (!b) return; const y = b.closest('.pg-year'), on = b.getAttribute('aria-pressed') !== 'true'; $$('[data-year]', y).forEach((q) => q.setAttribute('aria-pressed', String(on && q === b))); light(y, on ? b : null); });
  for (const n of ['pointerover', 'pointerout']) document.addEventListener(n, (ev) => { const b = ev.pointerType === 'mouse' && ev.target.closest && ev.target.closest('.pg-year [data-year]'); if (b) light(b.closest('.pg-year'), n === 'pointerover' ? b : kept(b.closest('.pg-year'))); });

  /* ── what Kiwi has to say about it, sentence by sentence ── */
  const told = { told: (b) => `<ul class="pg-told">${b.L.map((h) => `<li>${way(h.replace(/ → /g, ' › '))}</li>`).join('')}</ul>` };
  L.kind('.hx-content .kpg-card>[style*="line-height:1.8"]', (e) => ({ k: 'told', L: [...e.children].map(rich) }), told);
  L.kind('.hx-content .kpg-card>[style*="line-height:1.7"]', (e) => ({ k: 'told', L: rich(e).replace(/\. (?=[\p{Lu}\u0600-\u06ff])/gu, '.\u0000').split('\u0000') }));
  /* a name, and when or how */
  L.kind('.hx-content .kpg-card>[style*="line-height:1.9"],.hx-content .kpg-card>div:has(>div>span>.hx-ev)', (e) => { const R = [...e.children].map((r) => [T(r.firstElementChild), T(r.lastElementChild)]), ev = $('.hx-ev', e); return R.length && R.every((r) => r[0] && r[1]) ? { k: 'terms', L: R.map(([a, b]) => (ev ? { t: a, d: b.split(' · ') } : { t: a.split(', ')[0], d: [b, a.split(', ').slice(1).join(', ')] })) } : undefined; }, {
    terms: (b) => `<div class="pg-terms">${b.L.map((x) => `<div><b>${esc(x.t)}</b><p>${x.d.filter(Boolean).map(says).join('<br>')}</p></div>`).join('')}</div>`
  });

  /* what the channels take comes first, then what was sold and what came by itself */
  L.page('canaux', { compose(M, a) {
    const O = [], every = M.L.flatMap((b) => (b.k === 'pair' ? b.L.flat() : [b])), has = (k) => every.find((b) => b.k === k || b.L && Array.isArray(b.L) && b.L.some((x) => x && x.k === k)), c = has('chan'), n = has('year'); if (!c) return null;
    const q = c.k === 'chan' ? c : c.L.find((x) => x.k === 'chan'), sold = /^([\d\s\u00a0]+)/.exec(c.a || ''), S = n && /^(\d+)\s*%\s*[→›]\s*(\d+)\s*%/.exec(n.a || ''), F = [];
    if (q.sum) { const m = /^(.*\d)\s*(MAD.*)$/.exec(q.sum.fee); F.push({ l: q.sum.t.replace(/ j$/, ' jours'), v: m ? m[1].replace(/^[−-]/, '') : q.sum.fee, u: m ? m[2] : '', d: '', c: '' }); }
    if (sold) { F.push({ l: w('nights'), v: sold[1].trim(), u: '', d: '', c: '' }); c.a = ''; } if (S) { F.push({ l: n.t.split(' · ')[0], v: S[2], u: '%', d: w('was', S[1] + ' %'), c: 'good' }); n.a = ''; }
    if (F.length) O.push(a.hero({ k: 'figs', L: F })); M.L.flatMap((b) => (b.k === 'pair' && b.L.flat().includes(c) ? b.L.flat() : [b])).forEach((b, i) => O.push(a.sec({ ...b, id: (b.id || b.k) + i }))); return O;
  } });
})();
