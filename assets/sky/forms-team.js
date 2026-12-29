/* Kiwi · the windows of the team and of the customers, drawn for the living sky (form.js, form-kit.js). Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return;
  const said = (t) => t.replace(/\s·\s/g, ', ');
  /* someone who joins: their name is written at the top as it is typed, their initials with it */
  const typed = (d) => ['firstName', 'lastName'].map((n) => { const i = d.querySelector(`[data-f=${n}] input`); return i ? i.value.trim() : ''; }).filter(Boolean).join(' ');
  F.add('form.kt-ed', { w: 680, sky: true, title: (d, a) => typed(d) || a.tx(a.$('h3', d)), sub: (d, a) => { const r = a.$('[data-kt-role-prev]', d); return r ? a.tx(r) : ''; }, face: (d) => { const n = typed(d); return n ? K.face(n) : F.mi('person_add'); }, drop: '.kt-ed-who' });
  /* the hours of a week, one line per day, and their sum */
  F.add('.kt-qe-form', { w: 560, on: [
    ['.kt-qe-week', (e, a) => a.$$('.kt-qe-day', e).map((l) => { const q = a.$('input', l); return K.line(a, q, F.said('full', q.dataset.ktQeDay), { unit: 'h' }); })],
    ['.kt-qe-sum', (e, a) => ({ k: 'own', el: e, cls: 'fm-sum wide', html: `<b>${a.esc(a.tx(a.$('b', e)))}</b><small>${a.esc(a.tx(a.$('span', e)))}</small>` })]] });
  /* a pay slip: what was already paid */
  F.add('.pay-w', { w: 600, on: [['.pay-advs', (e, a) => a.$$('.pay-adv', e).map((r) => K.line(a, a.$('input', r), a.tx(a.$('label', r)), { unit: 'MAD' }))]] });
  /* someone of the team, as they are known */
  F.add('.kt-pv', { w: 620, sky: true, drop: '.kt-pv-head', title: (d, a) => a.tx(a.$('.kt-pv-name', d)), face: (d, a) => K.face(a.tx(a.$('.kt-pv-name', d))), sub: (d, a) => [a.tx(a.$('.kt-pv-role', d)), ...a.$$('.kt-pv-tag', d).map((x) => a.tx(x))].filter(Boolean).join(', '), on: [
    ['.kt-pv-code-row', (e, a) => { const b = a.$('button', e); return { k: 'took', el: e, t: a.$('b', e).textContent.trim(), btns: [K.btn(b, a.tx(b), a.glyph(b))] }; }]] });
  /* a customer: what they are worth first, then how to reach them, then what they bought */
  F.add('.cd-contact', { w: 620, sky: true, tag: false, face: (d, a) => K.face(a.tx(a.$('h3', d))), sub: (d, a) => { const r = a.$$('.cd-drow', d).map((x) => [a.tx(a.$('.k', x)), a.tx(a.$('.v', x))]), s = r.find((x) => x[0].split(' · ').length > 1 && !/\d/.test(x[1].split(' · ').pop())), v = r.find((x) => /^(ville|city|المدينة)/i.test(x[0])); return [s && s[1].split(' · ').pop(), v && v[1]].filter((x) => x && x !== '—').join(', '); }, on: [
    ['.cd-contact', (e, a) => a.$$('a', e).map((b) => ({ ...a.press(b), ic: a.mi(/^tel:/.test(b.href) ? 'call' : /wa\.me/.test(b.href) ? 'chat' : 'send') }))],
    ['.cd-drow', (e, a) => { const all = a.$$('.cd-drow', e.parentElement), R = all.map((x) => [a.tx(a.$('.k', x)), a.tx(a.$('.v', x))]); if (e !== all[0]) return null; const two = (x) => x[0].split(' · ').length === 2 && x[1].split(' · ').length === 2 && /\d/.test(x[1]), S = R.filter(two).flatMap((x) => { const k = x[0].split(' · '), v = x[1].split(' · '); return [[k[0], v[0]], [k[1], v[1]]]; }), out = [];
      if (S.length) out.push({ k: 'stats', el: e, rows: S.filter((x) => /\d/.test(x[1])) }); const L = R.filter((x) => !two(x) && x[1] && x[1] !== '—').map((x) => [x[0], said(x[1])]); if (L.length) out.push({ k: 'facts', el: a.$('.k', e), rows: L }); return out; }],
    ['.cd-history', (e, a) => { const L = a.$$('.cd-history-row', e); return [{ k: 'head', el: a.$('.cd-history-title', e), t: a.tx(a.$('.cd-history-title', e)) }, L.length ? { k: 'rows', el: e, rows: L.map((r) => { const m = a.$('.cd-history-meta', r), p = a.$('.cd-history-method', r), i = a.$('.cd-history-items', r), d = a.$('.cd-history-date', r); return { t: a.tx(i, '.cd-history-meta'), s: [[a.tx(d, '.cd-history-method').replace(', ', ' à '), p && a.tx(p), m && a.tx(m)].filter(Boolean).join(', ')], end: a.tx(a.$('.cd-history-amount', r)) }; }) } : { k: 'text', el: e, t: a.tx(e, '.cd-history-title') }]; }]] });
})();
