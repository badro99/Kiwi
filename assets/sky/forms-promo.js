/* Kiwi · what a shop offers for less, drawn for the living sky: a reduction, « two bought, one free », a combo.
 * Beside each form stands what the customer will see, or what the reduction comes to. Rules are read from today's
 * window and saved by it (assets/menu-promos-dashboard.js, assets/menu-promos-studio.js). */
(function () {
  'use strict';
  const F = window.KiwiSkyForm; if (!F) return; const K = F.kit, root = document.documentElement;
  const W = {
    fr: { dishes: 'Plats précis', from: 'Plats au choix', add: 'Choisir des plats', on: 'S’applique à', none: 'À choisir', code: 'Code', n: '{n} plats', price: 'Prix', view: 'Ce que verra le client' },
    en: { dishes: 'Specific dishes', from: 'Dishes to choose from', add: 'Choose dishes', on: 'Applies to', none: 'To be chosen', code: 'Code', n: '{n} dishes', price: 'Price', view: 'What the customer will see' },
    ar: { dishes: 'أطباق محددة', from: 'أطباق للاختيار', add: 'اختر الأطباق', on: 'يُطبّق على', none: 'يجب الاختيار', code: 'الرمز', n: '{n} أطباق', price: 'السعر', view: 'ما سيراه الزبون' }
  }, w = (k) => (W[root.lang] || W.fr)[k], ask = (fr, en, ar) => ({ fr, en, ar });
  const up1 = (t) => t.charAt(0).toUpperCase() + t.slice(1), put = (e, v) => { e.value = v; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); };
  /* « · aucun = tous les jours » is a sentence: « Aucun : tous les jours » */
  const hint = (a, e, s) => { const h = e && a.$(s, e); return h ? up1(a.tx(h).replace(/^·\s*/, '').replace(/\s*=\s*/, root.lang === 'fr' ? ' : ' : ': ')) : ''; }, before = (e) => { let q = e.previousElementSibling; while (q && !q.matches('.kf-label,.ps-lbl')) q = q.previousElementSibling; return q; };
  const chips = (a, e, label, on, more) => ({ k: 'choice', shape: 'chips', el: e, label, opts: a.$$('button', e).map((b) => ({ el: b, t: a.tx(b), on: on(b), off: b.disabled })), ...more }), lit = (b) => b.matches('.on,[aria-pressed=true]');
  /* the dishes of a menu are too many for a wall of tiles: one line says which, the list behind it is searched */
  const dishes = (a, e, label) => { const B = a.$$('[data-ps-item]', e), L = B.filter(lit).map((b) => a.tx(a.$('.ps-dish-t', b))); return { k: 'pick', el: e, wide: true, label, v: L.length > 3 ? w('n').replace('{n}', L.length) : L.join(', '), none: w('add'), many: () => a.$$('[data-ps-item]', e).map((b) => { const i = a.$('img', b); return { el: b, t: a.tx(a.$('.ps-dish-t', b)), end: a.tx(a.$('.ps-dish-p', b)), img: i ? i.src : '', on: lit(b), off: b.disabled }; }) }; };

  /* ── a reduction: how much, on what, when ── */
  F.add('.mp-form', {
    w: 900, main: '[data-mp-save]', lead: '[data-mp-field=name]', drop: '[data-mp-preview]', ask: ask('Nom de la promotion', 'Name of the promotion', 'اسم العرض'),
    on: [['.mp-row', (e, a) => {
      const k = a.$('[data-mp-field=kind]', e), v = a.$('[data-mp-field=value]', e), h = before(e);
      if (k) { const u = a.$('[data-mp-unit]', e); return [{ k: 'choice', shape: 'seg', el: k, label: a.tx(a.$('label', e)), opts: [...k.options].map((o) => ({ t: o.textContent.trim(), on: o.selected, set: () => put(k, o.value) })) }, { ...a.field(v), label: a.tx(u.parentElement, '[data-mp-unit]'), unit: a.tx(u), hint: '', wide: true }]; }
      const L = a.$$('input', e).map((i) => a.field(i)); L[0].hint = hint(a, h, '.mp-hint'); return L;
    }], ['.kf-label', (e) => (e.matches('.mp-when-title') ? undefined : null)], ['.mp-when-title', (e, a) => ({ k: 'head', el: e, t: a.tx(e) })],
    ['[data-mp-scopes]', (e, a) => chips(a, e, a.tx(before(e)), lit)], ['[data-mp-days]', (e, a) => chips(a, e, a.tx(before(e), '.mp-hint'), lit, { hint: hint(a, before(e), '.mp-hint') })],
    ['[data-mp-field=code]', (e, a) => ({ ...a.field(e), label: a.tx(before(e), '.mp-hint'), hint: a.tx(e.nextElementSibling), wide: true })], ['[data-mp-field=code]+.mp-note', () => null], /* a merchant knows what time it is where they are */ ['.mp-row+.mp-note', (e, a) => ({ k: 'text', el: e, t: a.tx(e).replace(/^[^.]*Africa\/Casablanca\.\s*/, '') })]],
    /* a code is asked for by few: it comes after what everyone fills in */
    order: (L) => { const i = L.findIndex((x) => x.el && x.el.matches && x.el.matches('[data-mp-field=code]')), c = i < 0 ? null : L.splice(i, 1)[0], n = L.findIndex((x) => x.k === 'text' && x.el.matches('.mp-when~.mp-note')); if (c) L.splice(n < 0 ? L.length : n, 0, c); return L; },
    side: (d, V, a) => {
      const k = a.$('[data-mp-field=kind]', d), v = a.$('[data-mp-field=value]', d), c = a.$('[data-mp-field=code]', d), P = a.$('[data-mp-preview]', d); if (!k || !v) return '';
      const n = (v.value || '0').replace('.', root.lang === 'en' ? '.' : ','), u = k.value === 'percent' ? '%' : 'MAD', S = a.$$('[data-mp-scope]', d).filter(lit).map((b) => a.tx(b)), li = (x, y) => `<li><span>${a.esc(x)}</span><b>${a.esc(y)}</b></li>`;
      return `<div class="fm-pm"><span>${a.esc(k.selectedOptions[0].textContent.trim())}</span><b class="q${+v.value ? '' : ' nil'}"><bdi dir="ltr">${k.value === 'fixed' ? '' : '−'}${a.esc(n)}</bdi><small>${u}</small></b><ul>${li(w('on'), S.join(', ') || w('none'))}${c && c.value.trim() ? li(w('code'), c.value.trim()) : ''}</ul>${P ? `<p>${a.esc(a.tx(P).replace(/\s·\s/g, ', ').replace(/\s→\s/g, ' › ').replace(/\s←\s/g, ' ‹ '))}</p>` : ''}</div>`;
    }
  });

  /* ── « so many bought, so many free » and the combo: beside them, the card as the customer gets it ── */
  const seen = (d, V, a) => {
    const c = a.$('[data-promo-preview] .ps-g-card', d), t = (s, r = c) => { const e = r && a.$(s, r); return e ? a.tx(e) : ''; }; if (!c) return '';
    const i = a.$('.ps-g-media img', c), b = t('.ps-g-badge'), s = t('.ps-g-price s'), R = a.$('.ps-r-row', d), z = a.$('.ps-r-save', d), y = a.$('[data-ps-saving]', d), save = z ? a.tx(z) : y ? a.tx(a.$('b', y) || y) : '';
    return `<div class="fm-cu"><span class="l">${a.esc(w('view'))}</span><div>${i ? `<img src="${a.esc(i.src)}" alt="">` : `<i aria-hidden="true">${a.esc(t('.ps-g-initial'))}</i>`}${b ? `<em>${a.esc(b)}</em>` : ''}</div><b>${a.esc(t('.ps-g-name'))}</b><p>${a.esc(t('.ps-g-now'))}${s ? ` <s>${a.esc(s)}</s>` : ''}</p>${t('.ps-g-note') ? `<small>${a.esc(up1(t('.ps-g-note')))}</small>` : ''}${t('.ps-g-until') ? `<small>${a.esc(t('.ps-g-until'))}</small>` : ''}${R ? `<div class="r"><span>${a.esc(a.tx(R.firstElementChild))}</span><span><s>${a.esc(t('s', R))}</s> <strong>${a.esc(t('b', R))}</strong></span></div>` : ''}${save ? `<p class="s">${a.esc(up1(save))}</p>` : ''}</div>`;
  };
  /* « 2 personnes », « 1 à choisir »: the number and its word on one side, less and more on the other */
  const less = (b, n, i) => `<button type="button" class="fm-ib" data-b="${n}" aria-label="${F.esc(b.getAttribute('aria-label') || '')}"${b.disabled ? ' disabled' : ''}>${F.ic(i)}</button>`;
  F.kinds({ count: (x) => F.box(x, 'fm-ct wide', `<div><p><b>${F.esc(x.n)}</b> ${F.esc(x.t)}</p>${less(x.btns[0], 0, 'minus')}${less(x.btns[1], 1, 'plus')}</div>`) });
  const count = (a, e, t) => ({ k: 'count', el: e, n: a.tx(a.$('b', e)), t, btns: a.$$('button', e) });
  const both = {
    w: 980, main: '[data-promo-save]', lead: '#ps-name', drop: '.ps-phone-wrap,.ps-num,[data-ps-saving]', side: seen,
    on: [['.ps-people', (e, a) => [{ k: 'choice', shape: 'seg', el: a.$('.ps-seg', e), label: '', opts: a.$$('[data-ps-people]', e).map((b) => ({ el: b, t: a.tx(b), on: lit(b) })) }, count(a, a.$('.ps-count', e), a.tx(a.$('[data-ps-people-l]', e)))]],
      ['#ps-name', (e, a) => ({ ...a.field(e), hint: '' })], ['.ps-lbl', (e, a) => (e.localName === 'label' && a.$('input', e) ? undefined : null)],
      ['[data-ps-presets]', (e, a) => chips(a, e, '', lit)], ['[data-ps-cats]', (e, a) => chips(a, e, '', lit, { hint: up1(a.tx(e.previousElementSibling)) })], ['.ps-hint', (e, a) => (e.matches(':has(+[data-ps-cats])') ? null : { k: 'text', el: e, t: up1(a.tx(e)) })], ['[data-ps-addstep]', (e, a) => ({ k: 'act', el: e, t: a.tx(e), ic: a.mi('add') })], ['label:has([data-ps-field=price])', (e, a) => ({ ...a.field(a.$('input', e)), label: w('price'), unit: 'MAD' })],
      ['[data-ps-dishes]', (e, a) => (a.$('[data-ps-item]', e) ? dishes(a, e, w('dishes')) : null)],
      ['[data-ps-step]', (e, a) => { const t = a.$('[data-ps-steplabel]', e), x = a.$('[data-ps-dropstep]', e); return { k: 'card', el: e, list: [{ ...a.field(t), label: t.getAttribute('aria-label'), unit: '' }, ...(a.$('.ps-count', e) ? [count(a, a.$('.ps-count', e), a.tx(a.$('.ps-step-h .ps-hint', e)))] : []), dishes(a, a.$('.ps-dishes', e), w('from'))], btns: x ? [K.btn(x, x.getAttribute('aria-label'), a.mi('close'))] : [] }; }],
      ['.ps-seg', (e, a) => { const B = a.$$('[data-ps-when]', e); return { k: 'choice', shape: 'seg', el: e, label: '', opts: B.map((b) => ({ el: b, t: a.tx(b), on: lit(b) })) }; }],
      ['[data-ps-days]', (e, a) => chips(a, e, a.tx(before(e)), lit)],
      ['.ps-moments .ps-row', (e, a) => { const L = a.$$('input', e).map((i) => a.field(i)); L[0].hint = hint(a, before(e), '.ps-hint'); return L; }],
      ['label:has([data-ps-field=badge])', (e, a) => { const l = a.$('.ps-lbl', e); return { ...a.field(a.$('input', e)), label: a.tx(l, '.ps-hint'), hint: hint(a, l, '.ps-hint') }; }]]
  };
  F.add('.ps-sheet:has([data-ps-presets])', { ...both, ask: ask('Nom de l’offre, facultatif', 'Name of the offer, optional', 'اسم العرض، اختياري') });
  F.add('.ps-sheet', { ...both, ask: ask('Nom du combo', 'Name of the combo', 'اسم الكومبو') });
})();
