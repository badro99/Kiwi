/* Kiwi · the windows that belong to one trade: the boutique, the hotel, the spa, the caterer, the laundry…, then the
 * short questions every trade asks (form.js, form-kit.js). Read last: the first recipe that fits is the one that
 * draws. Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return;
  /* what every trade writes down: a care, a room, a parcel, a batch… its name is the title */
  F.add('.tw-form', { w: 640, lead: '[name=title]', base: '.tw-modal-actions' });

  /* ── the boutique ── */
  F.add('[data-bqx-cname]', { w: 520, lead: '[data-bqx-cname]', ask: { fr: 'Nom de la catégorie', en: 'Category name', ar: 'اسم الفئة' }, on: [
    ['.bqx-cat-sw', (e, a) => { const l = a.$('label', e.parentElement); return { k: 'choice', shape: 'chips', el: e, label: l ? a.tx(l) : '', opts: a.$$('button', e).map((b) => ({ el: b, t: b.getAttribute('aria-label'), on: b.matches('.on'), ic: `<i class="dt" style="background:${getComputedStyle(b).backgroundColor}"></i>` })) }; }]] });
  F.add('[data-bqx-crename]', { w: 480 });
  /* price lists. Before every price of a list is worked out again: how many change, what some of them become, and whether one is sold below what it cost */
  const lg = () => document.documentElement.lang, PL = { fr: { re: (v) => (v ? `Recalculer à ${v}` : 'Recalculer ce tarif'), all: (n) => `Les ${n} articles changent de prix.`, some: (n, m) => `${n} article${n > 1 ? 's' : ''} sur ${m} change${n > 1 ? 'nt' : ''} de prix.`, none: 'Aucun prix ne change.', ex: 'Par exemple', was: 'au lieu de ', go: (n) => `Appliquer à ${n} article${n > 1 ? 's' : ''}`, off: (t) => `Retirer « ${t} »` },
    en: { re: (v) => (v ? `Recalculate at ${v}` : 'Recalculate this list'), all: (n) => `All ${n} items change price.`, some: (n, m) => `${n} of ${m} items change price.`, none: 'No price changes.', ex: 'For example', was: 'instead of ', go: (n) => `Apply to ${n} item${n > 1 ? 's' : ''}`, off: (t) => `Remove “${t}”` },
    ar: { re: (v) => (v ? `إعادة الحساب بـ ${v}` : 'إعادة حساب هذه التسعيرة'), all: (n) => `أثمان كل السلع تتغير (${n}).`, some: (n, m) => `${n} من ${m} سلعة يتغير ثمنها.`, none: 'لا يتغير أي ثمن.', ex: 'مثلاً', was: 'بدل ', go: (n) => `تطبيق على ${n} سلعة`, off: (t) => `حذف «${t}»` } }, pl = () => PL[lg()] || PL.fr;
  const tail = (d) => { const t = (d.querySelector('h1,h2,h3') || {}).textContent || ''; return t.slice(t.indexOf(' · ') + 3).trim(); }, many = (d) => (d.querySelector('.pl-plan>.pl-sub').textContent.match(/\d+/g) || [0, 0]).map(Number), costed = () => { try { return window.KiwiBoutiqueCatalog.listProducts().some((x) => +x.cost > 0); } catch (_) { return false; } };
  F.add('.pl-plan', { w: 600, main: '[data-pl-derive-go]', title: (d) => { const n = parseFloat(tail(d).replace(',', '.')) || 0, sp = lg() === 'en' ? '' : '\u00a0', v = n ? (n > 0 ? '+' : '−') + String(Math.abs(n)).replace('.', lg() === 'en' ? '.' : ',') + sp + '%' : ''; return pl().re(v && lg() === 'ar' ? '\u2066' + v + '\u2069' : v); },
    feet: (foot, L, d) => foot.map((b) => (b.el.matches('[data-pl-derive-go]') ? { ...b, t: pl().go(many(d)[0]) } : b)), on: [
      ['.pl-plan>.pl-sub:first-child', (e, a) => { const [n, m] = many(a.$('.pl-plan', e.closest('.kiwi-modal')).closest('.kiwi-modal')); return { k: 'text', el: e, t: !n ? pl().none : n === m && n > 1 ? pl().all(n) : pl().some(n, m) }; }],
      /* nobody can say « none below its cost » when no cost was ever written down */
      ['.pl-plan>.pl-sub:nth-child(2)', (e, a) => (a.$('.pl-under', e) ? { k: 'text', el: e, t: a.tx(e), err: true } : costed() ? { k: 'text', el: e, t: a.tx(e) } : null)],
      ['.pl-wrap', (e, a) => [{ k: 'head', id: 'pl-ex', el: a.$('thead', e), t: pl().ex }, { k: 'rows', el: e, rows: a.$$('tbody tr', e).map((r) => { const C = [...r.children], u = a.$('.pl-under', r); return { t: a.tx(C[0]), s: [pl().was + a.tx(C[1]) + (u ? (lg() === 'ar' ? '، ' : ', ') + a.tx(u) : '')], end: a.tx(C[2], '.pl-fb') }; }) }]]] });
  F.add('[data-pl-confirm]', { w: 520, title: (d) => pl().off(tail(d)), feet: (foot) => foot.map((b) => (b.el.matches('[data-pl-confirm]') ? { ...b, no: true } : b)) });
  F.add('.pl-form', { w: 620, lead: '[data-n]', ask: { fr: 'Nom du tarif', en: 'Price list name', ar: 'اسم التعرفة' } });
  F.add('[data-wo-force]', { w: 520, on: [['ul', (e, a) => ({ k: 'rows', el: e, rows: a.$$('li', e).map((l) => { const [t, v] = a.tx(l).split(' : ').map((x) => x.replace(/\s·\s/g, ', ').replace(/^1 demandé.*/, '1 demandé')); return { t, s: [v] }; }) })]] });
  F.add('[data-bqx-reassign]', { w: 480 });
  /* a promotion: what one writes on one side, what it will do to the prices on the other */
  F.add('[data-bpd-shell]', { w: 1060, sky: true, drop: '.bpd-preview,.bpd-problem', lead: '.bpd-step:first-of-type .bpd-field:first-child .bpd-input', ask: { fr: 'Nom de la promotion', en: 'Name of the promotion', ar: 'اسم العرض' },
    side: (d, V, a) => { const p = a.$('.bpd-preview', d), px = (e) => a.esc(window.KiwiSkyDrawing.plain(a.tx(e))); if (!p) return ''; const n = a.$('.bpd-preview-head', p), S = a.$$('.bpd-swap>div', p), g = a.$('.bpd-give', p), R = a.$$('.bpd-srow', p).slice(0, 6), why = a.$('.bpd-problem', d), one = (e, c) => (e ? `<div class="${c}"><dt>${px((a.$('span', e)))}</dt><dd>${px((a.$('b', e)))}</dd></div>` : ''); return `<div class="fm-pm">${n ? `<b>${px((a.$('b', n)))}</b><span>${px((a.$('span', n)))}</span>` : ''}${S.length ? `<dl>${one(S[0], 'was')}${one(S[1], '')}</dl>` : ''}${g ? `<p>${px((g))}</p>` : ''}${R.length ? `<ul>${R.map((r) => `<li><span>${px((a.$('.name', r)))}</span>${[...a.$('.prices', r).children].map((x) => `<${x.localName}>${px((x))}</${x.localName}>`).join('')}</li>`).join('')}</ul>` : ''}${why && !R.length ? `<p>${px((why))}</p>` : ''}</div>`; }, on: [
      ['.bpd-step>header', (e, a) => ({ k: 'head', el: e, t: a.tx(a.$('b', e)) })],
      ['.bpd-chips:has(>button)', (e, a) => ({ k: 'choice', shape: 'chips', el: e, label: '', opts: a.$$('button', e).map((b) => ({ el: b, t: a.tx(b), on: b.matches('.on') || b.getAttribute('aria-pressed') === 'true' })) })]] });
  /* a customer who asks to send something back: what it is worth, why, and what they bought before */
  F.add('.kx-stat-3', { w: 640, on: [
    /* an empty frame is not a photo, and a line of four words is a line of a list */
    ['.kiwi-modal-body>div:not([class])', (e, a) => { const C = [...e.children]; if (!C.length) { const n = e.nextElementSibling, f = n && n.firstElementChild; return n && f && !f.children.length && !a.$('img', n) && n.children.length > 2 ? null : undefined; } if (!a.$('.mono', e)) return a.$('img', e) ? undefined : null; return { k: 'rows', el: e, rows: C.map((r) => { const q = [...r.children].map((x) => a.tx(x)); return { t: q[1] || q[0], s: [[q[0], q[3]].filter(Boolean).join(', ')], end: q[2] || '' }; }) }; }],['.kx-stat-3', (e, a) => ({ k: 'stats', el: e, rows: a.$$('.stat', e).map((s) => { const q = a.$('.sub', s), l = a.tx(a.$('.l', s)); return [l.charAt(0) + l.slice(1).toLowerCase(), a.tx(a.$('.v', s)), q ? a.tx(q) : '']; }) })]] });
  /* one of several: the method, the item that replaces */
  F.add('.wiz-choice', { w: 560, on: [['.wiz-choice', (e, a) => { const L = [...e.parentElement.children].filter((x) => x.matches('.wiz-choice')); if (e !== L[0]) return null; return K.go(L.map((c) => { const t = a.$('.wc-t', c), d = a.$('.wc-d', c), n = [...c.children].filter((x) => !a.$('.wc-t', x) && !x.matches('.wc-ic')).map((x) => a.tx(x)).join(' '); return { el: c, t: a.tx(t), s: d ? a.tx(d) : '', end: n, ic: a.glyph(a.$('.wc-ic', c)) }; }), { el: e.parentElement, find: L.length > 4 }); }],
    ['.kf-group:has(+ div + div .wiz-choice)', () => null]] });

  /* ── a question before something is done for good ── */
  F.add('[data-confirm],[data-cf-ok]', { w: 460 });
  /* Kiwi's own question (ask.js): to stay is an answer too when it has a name of its own */
  F.add('[data-kq-yes]', { w: 460, main: '[data-kq-yes]', on: [['[data-kq-no]', (e, a) => ({ k: 'act', el: e, t: a.tx(e) })]] });
  /* a window that only says one thing */
  F.add('.kiwi-modal-body>:only-child:not(:has(*)),.kiwi-drawer-body>:only-child:not(:has(*))', { w: 480 });
})();
