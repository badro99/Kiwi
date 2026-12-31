/* Kiwi · the windows of the team and of the customers, drawn for the living sky (form.js, form-kit.js). Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return; const esc = F.esc;
  const said = (t) => t.replace(/\s·\s/g, ', ');
  /* someone who joins: their name is written at the top as it is typed, their initials with it */
  const typed = (d) => ['firstName', 'lastName'].map((n) => { const i = d.querySelector(`[data-f=${n}] input`); return i ? i.value.trim() : ''; }).filter(Boolean).join(' ');
  F.add('form.kt-ed', { w: 680, sky: true, title: (d, a) => typed(d) || a.tx(a.$('h3', d)), sub: (d, a) => { const r = a.$('[data-kt-role-prev]', d); return r ? a.tx(r) : ''; }, face: (d) => { const n = typed(d); return n ? K.face(n) : F.mi('person_add'); }, drop: '.kt-ed-who' });
  /* one person, one day: when they start and when they finish. The hours the week already uses are one press away; a cell
     that is empty has nothing to clear. Today's box closes on any press outside of itself: a press in ours is not outside */
  const WEEK = { fr: 'Déjà dans la semaine', en: 'Already in the week', ar: 'مستعملة هذا الأسبوع' }; let cell = '';
  for (const k of ['pointerdown', 'click']) addEventListener(k, (e) => { const c = e.target.closest && e.target.closest('.pg-week .r .c'); if (c) cell = c.className; }, { capture: true, passive: true });
  addEventListener('mousedown', (e) => { if (e.target.closest && e.target.closest('.pp') && document.querySelector('body>.kt-shpop')) e.stopImmediatePropagation(); }, true);
  const put = (i, v) => { i.value = v; for (const n of ['input', 'change']) i.dispatchEvent(new Event(n, { bubbles: true })); };
  const used = () => {
    const N = new Map(); document.querySelectorAll('.kt-plan-table .kt-plan-cell.on .kt-sh').forEach((b) => { const [x, y] = [...b.querySelectorAll('.kt-sh-t')].map((q) => (/\d\d:\d\d/.exec(q.textContent) || [''])[0]); if (x && y) N.set(x + ' ' + y, (N.get(x + ' ' + y) || 0) + 1); });
    return [...N].sort((p, q) => q[1] - p[1]).slice(0, 4).map(([k]) => k.split(' ')).sort((p, q) => (p[0] < q[0] ? -1 : 1));
  };
  F.add('.kt-shpop', { w: 480, sky: true, base: '.kt-shpop-foot', main: '[data-sh-save]', drop: '.kt-shpop-head',
    title: (d, a) => { d.__kiwiClose = () => document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return a.tx(a.$('.kt-shpop-head b', d)); },
    face: (d, a) => K.face(a.tx(a.$('.kt-shpop-head b', d))),
    sub: (d, a) => { const t = a.tx(a.$('.kt-shpop-head span', d)); return t ? t[0].toUpperCase() + t.slice(1) : ''; }, on: [
      ['.kt-shpop-times', (e, a) => { const I = a.$$('input', e), L = used(), chips = { k: 'choice', id: 'used', shape: 'chips', el: e, label: WEEK[document.documentElement.lang] || WEEK.fr, opts: L.map(([x, y]) => ({ t: `\u2066${x} – ${y}\u2069`, on: I[0].value === x && I[1].value === y, set() { put(I[0], x); put(I[1], y); } })) }; return [...I.map((i) => a.field(i)), ...(L.length ? [chips] : [])]; }],
      ['.kt-shpop-sum', (e, a) => { const b = a.$('b', e), t = a.tx(e, 'b'); if (!e.textContent.trim()) return null; return { k: 'own', el: e, cls: 'fm-sum wide', html: b ? `<b>${esc(a.tx(b))}</b><small>${esc(t)}</small>` : `<small>${esc(a.tx(e))}</small>` }; }],
      ['[data-sh-clear]', () => (/\b(on|rest)\b/.test(cell) ? undefined : null)], ['[data-sh-rest]', () => (/\brest\b/.test(cell) ? null : undefined)]] });
  /* the hours of a week, one line per day, and their sum */
  F.add('.kt-qe-form', { w: 560, on: [
    ['.kt-qe-week', (e, a) => a.$$('.kt-qe-day', e).map((l) => { const q = a.$('input', l); return K.line(a, q, F.said('full', q.dataset.ktQeDay), { unit: 'h' }); })],
    ['.kt-qe-sum', (e, a) => ({ k: 'own', el: e, cls: 'fm-sum wide', html: `<b>${a.esc(a.tx(a.$('b', e)))}</b><small>${a.esc(a.tx(a.$('span', e)))}</small>` })]] });
  /* what the rules of the shop say of a proposal: what is missing, day by day, or that nothing is */
  const verdict = (e, a) => { const L = a.$$('em', e), h = a.$('strong', e), t = said(a.tx(h || a.$('span', e))); return L.length ? { k: 'bill', el: e, t, end: '', rows: L.map((q) => { const p = a.tx(q).split(' · '); return { t: p.slice(0, -1).join(', '), end: p[p.length - 1] }; }) } : { k: 'text', el: e, t, err: e.matches('.is-blocker') ? ' ' : '' }; };
  if (window.KiwiSkyWords) window.KiwiSkyWords.more({ fr: { 'Nombre de shifts par jour': 'Nombre de services par jour' } });
  /* the week shared out fairly: how many hours each one gets, before anything is written */
  F.add('.kt-fair-review', { w: 560, main: '[data-action=kt-plan-fair-confirm]', title: (d, a) => said(a.tx(a.$('.kt-opt-summary strong', d))).replace(/affectation/, 'service').replace(/assignment/, 'shift'), sub: (d, a) => a.tx(a.$('.kt-opt-summary p', d)), on: [
    ['.kt-opt-summary', () => null],
    ['.kt-fair-review', (e, a) => { const R = a.$$('.kt-fair-review-row', e).map((r) => { const v = a.tx(a.$('span', r)).replace(/\s*h$/, document.documentElement.lang === 'ar' ? '\u00a0س' : '\u00a0h'); return { t: a.tx(a.$('b', r)), v, n: parseFloat(v.replace(/[^\d.,]/g, '').replace(',', '.')) || 0 }; }), top = Math.max(1, ...R.map((r) => r.n)), P = a.$$('.kt-opt-summary p', e.parentElement); return [R.length ? { k: 'bars', el: e, rows: R.map((r) => ({ t: r.t, v: r.v, p: r.n / top * 100 })) } : null, P[1] ? { k: 'text', el: P[1], t: a.tx(P[1]) } : null]; }],
    ['.kt-plan-issue', verdict]] });
  /* the shifts that would fill the gaps, one line each: who, from when to when, and what it costs */
  F.add('[data-kt-opt-row]', { w: 720, main: '[data-action=kt-plan-optimize-confirm]', sub: (d, a) => [a.tx(a.$('[data-kt-opt-head]', d)), said(a.tx(a.$('[data-kt-opt-total]', d)))].filter(Boolean).join(', '), on: [
    ['.kt-opt-summary', () => null],
    ['.kt-opt-dayhead', (e, a) => { const s = a.$('span', e); return { k: 'bill', cls: 'dy', el: e, t: F.said('full', s.dataset.ktOptDay), end: said(a.tx(s)), rows: [] }; }],
    ['[data-kt-opt-row]', (e, a) => { const c = a.$('[data-kt-opt-pick]', e), p = a.$('[data-kt-opt-who]', e), [f, t] = a.$$('input[type=time]', e), g = a.$('[data-kt-opt-fig]', e), n = a.$('[data-kt-opt-warn]', e), warn = n && !n.hidden ? a.tx(n) : '', l = (q) => q.getAttribute('aria-label');
      return { k: 'set', el: e, pre: 1, cls: 'fm-tm' + (c.checked ? '' : ' out'), cols: '42px minmax(0,1fr) 122px 122px', cp: '42px calc(50% - 54px) minmax(0,1fr)', hint: warn || !c.checked ? '' : said(a.tx(g)), err: warn && c.checked ? warn.replace(/^./, (m) => m.toUpperCase()) : '', list: [{ ...a.field(p), k: 'pick', label: l(p), v: p.selectedOptions[0] ? p.selectedOptions[0].textContent.trim() : '', hint: '' }, { ...a.field(f), label: l(f), unit: '' }, { ...a.field(t), label: l(t), unit: '' }], btns: [K.btn(c, l(c), c.checked ? a.ic('tick') : '')] }; }],
    ['.kt-plan-issue', verdict]] });
  /* the staff app, handed to each one: the square to scan, the link, then a message per person */
  F.add('.kt-inv', { w: 640, tag: false, on: [
    ['.kt-inv-top', (e, a) => {
      const q = a.$('.kt-inv-qr svg', e), c = a.$('[data-kt-inv-copy]', e), any = a.$('.kt-inv-acts a', e), b = (n, ic, x) => `<button type="button" data-b="${n}">${a.mi(ic)}${esc(a.tx(x))}</button>`;
      return { k: 'own', el: e, cls: 'wide fm-cod fm-inv' + (q ? '' : ' alone'), btns: [c, any], html: `${q ? `<div class="q">${q.outerHTML}</div>` : ''}<div class="t">${q ? `<small>${esc(a.tx(a.$('.kt-inv-k', e)))}</small>` : ''}<p class="u" dir="ltr">${esc(a.tx(a.$('.kt-inv-url', e)).replace(/^https?:\/\//, ''))}</p><p class="bs">${b(0, 'content_copy', c)}${b(1, 'chat', any)}</p></div>` };
    }],
    ['.kt-inv li', (e, a) => { const n = a.$('.who span', e), b = a.$('a', e); return { k: 'took', el: e, t: a.tx(a.$('.who b', e)), s: n ? a.tx(n) : '', btns: b ? [K.btn(b, a.tx(b), a.mi('chat'))] : [] }; }]] });
  /* a pay slip: what was already paid */
  F.add('.pay-w', { w: 600, on: [['.pay-advs', (e, a) => a.$$('.pay-adv', e).map((r) => K.line(a, a.$('input', r), a.tx(a.$('label', r)), { unit: 'MAD' }))]] });
  /* someone of the team, as they are known */
  F.add('.kt-pv', { w: 620, sky: true, drop: '.kt-pv-head', title: (d, a) => a.tx(a.$('.kt-pv-name', d)), face: (d, a) => K.face(a.tx(a.$('.kt-pv-name', d))), sub: (d, a) => [a.tx(a.$('.kt-pv-role', d)), ...a.$$('.kt-pv-tag', d).map((x) => a.tx(x))].filter(Boolean).join(', '), on: [
    ['.kt-pv-code-row', (e, a) => { const b = a.$('button', e); return { k: 'took', el: e, t: a.$('b', e).textContent.trim(), btns: [K.btn(b, a.tx(b), a.glyph(b))] }; }]] });
  /* someone who leaves: their last day, and what it changes for their code and their pay. Added by mistake: everything goes. The same frame asks since when a new rate counts */
  F.add('.kt-lv', { w: 520, sky: true, main: '[data-action=kt-confirm-delete],[data-action=kt-confirm-erase],[data-kt-rate-save]', drop: 'style,.kt-lv-who', face: (d, a) => K.face(a.tx(a.$('.kt-lv-who b', d))), sub: (d, a) => { const n = a.tx(a.$('.kt-lv-who b', d)), r = a.tx(a.$('.kt-lv-who small', d)); return d.querySelector('[data-kt-last]') && r || [n, r].filter(Boolean).join(', '); }, on: [
    ['.kt-lv-erase', (e, a) => ({ ...a.press(e), no: true })]] });
  /* a customer: what they are worth first, then how to reach them, then what they bought */
  F.add('.cd-contact', { w: 620, sky: true, tag: false, face: (d, a) => K.face(a.tx(a.$('h3', d))), sub: (d, a) => { const r = a.$$('.cd-drow', d).map((x) => [a.tx(a.$('.k', x)), a.tx(a.$('.v', x))]), s = r.find((x) => x[0].split(' · ').length > 1 && !/\d/.test(x[1].split(' · ').pop())), v = r.find((x) => /^(ville|city|المدينة)/i.test(x[0])); return [s && s[1].split(' · ').pop(), v && v[1]].filter((x) => x && x !== '—').join(', '); }, on: [
    ['.cd-contact', (e, a) => a.$$('a', e).map((b) => ({ ...a.press(b), ic: a.mi(/^tel:/.test(b.href) ? 'call' : /wa\.me/.test(b.href) ? 'chat' : 'send') }))],
    ['.cd-drow', (e, a) => { const all = a.$$('.cd-drow', e.parentElement), R = all.map((x) => [a.tx(a.$('.k', x)), a.tx(a.$('.v', x))]); if (e !== all[0]) return null; const two = (x) => x[0].split(' · ').length === 2 && x[1].split(' · ').length === 2 && /\d/.test(x[1]), S = R.filter(two).flatMap((x) => { const k = x[0].split(' · '), v = x[1].split(' · '); return [[k[0], v[0]], [k[1], v[1]]]; }), out = [];
      if (S.length) out.push({ k: 'stats', el: e, rows: S.filter((x) => /\d/.test(x[1])) }); const L = R.filter((x) => !two(x) && x[1] && x[1] !== '—').map((x) => [x[0], said(x[1])]); if (L.length) out.push({ k: 'facts', el: a.$('.k', e), rows: L }); return out; }],
    ['.cd-history', (e, a) => { const L = a.$$('.cd-history-row', e); return [{ k: 'head', el: a.$('.cd-history-title', e), t: a.tx(a.$('.cd-history-title', e)) }, L.length ? { k: 'rows', el: e, rows: L.map((r) => { const m = a.$('.cd-history-meta', r), p = a.$('.cd-history-method', r), i = a.$('.cd-history-items', r), d = a.$('.cd-history-date', r); return { t: a.tx(i, '.cd-history-meta'), s: [[a.tx(d, '.cd-history-method').replace(', ', ' à '), p && a.tx(p), m && a.tx(m)].filter(Boolean).join(', ')], end: a.tx(a.$('.cd-history-amount', r)) }; }) } : { k: 'text', el: e, t: a.tx(e, '.cd-history-title') }]; }]] });
})();
