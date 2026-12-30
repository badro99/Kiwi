/* Kiwi · a hotel's month and its accounts, under the living sky: how many rooms are free each day, who one has an agreement with.
 * live.js reads today's page; this file says how a day, an account and an agreed price are drawn. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$, T, one, own, at, act, field } = L.api, root = document.documentElement, D = () => window.KiwiSkyDrawing.D, esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const W = {
    fr: { free: (n, s) => `${n} libre${n > 1 ? 's' : ''} sur ${s}`, day: 'Libres ce jour-là', nil: 'Complet', to: 'du {a} au {b}' },
    en: { free: (n, s) => `${n} free of ${s}`, day: 'Free that day', nil: 'Full', to: '{a} to {b}' },
    ar: { free: (n, s) => `${n} شاغرة من ${s}`, day: 'الشاغر في ذلك اليوم', nil: 'ممتلئ', to: 'من {a} إلى {b}' }
  }, w = (k) => (W[root.lang] || W.fr)[k], loc = () => (root.lang === 'ar' ? 'ar-MA-u-nu-latn' : root.lang === 'en' ? 'en-GB' : 'fr-FR');
  const soft = (t) => t.replace(/\s·\s/g, ', ').replace(/^\+\s*/, ''), day = (s) => { const d = new Date(s + 'T12:00:00'); return isNaN(d) ? s : window.KiwiSkyDrawing.first(d.toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })); };

  /* ── a month of nights: each day says how many rooms are left, and fills as they go ── */
  let sel = 0, month = '';
  /* the first day of the month is where its row of initials begins */
  const lead = (N) => { const I = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc(), { weekday: 'narrow' })), S = N.slice(0, 7).join('|'); for (let o = 0; o < 7; o++) if ([...I.slice(o), ...I.slice(0, o)].join('|') === S) return { o, I }; return { o: 0, I: N.slice(0, 7) }; };
  L.kind('.hx-cu-availability-page', (e) => {
    const t = $('.hx-dispo-table', e), B = $('.hx-dispo-bar', e), b = (n) => $(`[data-action=hx-dispo-${n}]`, e), H = t ? $$('thead th', t).slice(1) : [], R = t ? $$('tbody tr', t) : [], C = R.filter((r) => !r.matches('.hx-dispo-total')), f = R.find((r) => r.matches('.hx-dispo-free')), num = (r) => $$('td', r).map((d) => +T(d) || 0), bad = $('.hx-billing-notice', e), q = $('[data-hx-dispo-cat]', e);
    return { k: 'avail', t: one('h3', e), s: one('.hx-cu-tape-head p', e), back: act(b('back')), m: B ? one('strong', B) : '', a: B && at(b('prev')), z: B && at(b('next')), now: B && act(b('today')), again: B && act(b('refresh')), cat: q && q.options.length > 2 ? field(q) : null, sum: B ? soft(one('small', B)) : one('[data-hx-dispo-page-body] p', e), bad: bad ? T(bad) : '',
      N: H.map((h) => one('b', h)), D: H.map((h, i) => ({ n: one('span', h), now: h.matches('.today'), free: f ? num(f)[i] : 0 })), R: C.map((r) => { const h = $('th', r); return { t: own(h), n: +one('small', h) || 0, c: num(r) }; }) };
  }, { avail: (b) => {
    const all = b.R.reduce((s, r) => s + r.n, 0), l = lead(b.N); if (month !== b.m) { month = b.m; sel = Math.max(0, b.D.findIndex((d) => d.now)); }
    return `<header class="ns-h"><div><h3>${esc(b.t)}</h3><p>${esc(b.s)}</p></div><nav>${D().act({ ...b.back, t: b.back.t.replace(/^[←→]\s*/, '') })}</nav></header>${b.m ? `<div class="pg-night-bar">${D().step({ a: b.a, z: b.z, t: b.m.charAt(0).toUpperCase() + b.m.slice(1) })}${D().act(b.now)}${b.cat ? D().select(b.cat) : ''}<span>${esc(b.sum)}</span>${D().act(b.again)}</div>` : ''}${b.bad ? `<p class="rs-note dn">${esc(b.bad)}</p>` : ''}${b.D.length ? `<div class="pg-night-cal"><div class="n" aria-hidden="true">${l.I.map((n) => `<span>${esc(n)}</span>`).join('')}</div><div class="d">${'<i></i>'.repeat(l.o)}${b.D.map((d, i) => `<button type="button" data-av="${i}" class="${d.now ? 'now' : ''}${d.free ? '' : ' full'}${i === sel ? ' on' : ''}" style="--p:${all ? (1 - d.free / all).toFixed(3) : 0}" aria-label="${esc(d.n + ', ' + (d.free ? w('free')(d.free, all) : w('nil')))}"><small>${esc(d.n)}</small><b>${d.free}</b></button>`).join('')}</div></div>${detail(b)}` : `<p class="lv-say">${esc(b.sum)}</p>`}`;
  } });
  const detail = (b) => { const d = b.D[sel]; return d ? `<div class="pg-night-day" aria-live="polite"><b>${esc(d.n)} ${esc(b.m)}</b>${b.R.map((r) => { const n = r.n - (r.c[sel] || 0); return `<p><span>${esc(r.t)}</span><em class="${n ? '' : 'no'}">${esc(n ? w('free')(n, r.n) : w('nil'))}</em></p>`; }).join('')}</div>` : ''; };
  document.addEventListener('click', (ev) => { const c = ev.target.closest && ev.target.closest('.pg-night-cal [data-av]'), M = c && L.model, b = M && [...M.L].find((x) => x.k === 'avail'); if (!b) return; sel = +c.dataset.av; $$('[data-av]', c.parentElement).forEach((q) => q.classList.toggle('on', q === c)); const o = $('.pg-night-day', c.closest('.pg-night-cal').parentElement); if (o) o.outerHTML = detail(b); });

  /* ── the people a hotel has an agreement with ── */
  const card = (c, more) => { const p = $('.hx-commercial-price', c), P = [one('.hx-kicker', c), ...$$('p:not(.hx-commercial-price)', c).map(T), more ? '' : one('small', c)].map(soft).filter(Boolean), m = p ? /^(.*?)\s*(MAD.*)$/.exec(T(p)) : null; return { t: one('h3', c), s: more ? [...P, more(one('small', c))] : P, n: m ? [`${m[1]} MAD`] : [], b: [], f: [], acts: $$('button', c).map((x) => { const q = x.cloneNode(true); $$('.sr-only', q).forEach((s) => s.remove()); return { ...act(x), t: T(q) }; }), u: m ? soft(m[2]) : '' }; };
  L.kind('.hx-commercial', (e) => {
    const S = $$('.hx-commercial-summary>div', e), f = $('.hx-commercial-filter', e), g = $$('.hx-commercial-grid', e), h = $('.hx-sec-head', e), A = $$('.hx-commercial-head button', e), Z = $$(':scope>.hx-commercial-tools button', e), say = $('.hx-commercial-feedback', e), ready = S.length && !T(S[0]).includes('…');
    /* what is chosen applies at once, there is no button to press */
    if (f && !f.dataset.skNow) { f.dataset.skNow = '1'; f.addEventListener('change', () => f.requestSubmit()); }
    const q = f && $('select', f), i = f && $('input', f), acc = g[0] ? $$('.hx-commercial-card', g[0]) : [], con = g[1] ? $$('.hx-commercial-card', g[1]) : [], range = (t) => { const m = /(\d{4}-\d\d-\d\d)\D+(\d{4}-\d\d-\d\d)/.exec(t); return m ? w('to').replace('{a}', day(m[1])).replace('{b}', day(m[2])) : t; };
    return [{ k: 'top', L: [...A.slice(1), ...A.slice(0, 1)].map((b, n, X) => ({ ...act(b), t: T(b).replace(/^\+\s*/, ''), k: n === X.length - 1 })) }, { k: 'note', t: one('.hx-commercial-head p', e) },
      ready ? { k: 'figs', L: S.map((s) => ({ l: one('span', s), v: one('strong', s), u: '', d: one('small', s), c: '' })) } : null,
      ready ? null : { k: 'note', t: T(say), c: 'bad' }, { k: 'tools', L: [q ? field(q) : null, i ? { k: 'find', v: i.value, i: at(i), ph: i.placeholder } : null].filter(Boolean) },
      acc.length ? { k: 'rows', L: acc.map((c) => card(c)) } : g[0] && ready ? { k: 'note', big: true, t: T(g[0]) } : null, { k: 'acts', L: Z.map((b) => ({ ...act(b), t: T(b).replace(/^\+\s*/, '') })) },
      h ? { k: 'card', t: one('h2', h), a: '', acts: [], tools: [], L: con.length ? [{ k: 'rows', L: con.map((c) => { const r = card(c, range); r.s.push(r.u); return r; }) }] : [{ k: 'note', t: g[1] ? T(g[1]) : '' }] } : null].filter(Boolean);
  });
})();
