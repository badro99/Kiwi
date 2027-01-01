/* Kiwi · an article of a shop, and its stock taken with a scanner, drawn for the living sky (form.js, form-kit.js).
 * Inert unless <html data-sky>.
 *
 *   the card of an article     its place, its stock and what is added to it, its codes, its history, who supplies it
 *                              (boutique-sizes.js, market-shelf.js, boutique-sourcing.js)
 *   a delivery, a count        one screen, as today: every scan adds one, a code nobody knows asks for a name and a price,
 *                              the differences are shown before they are kept (market-stock.js)
 *
 * The window behind counts and saves. A scanner is heard by it wherever the hand is. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return; const { esc, box, under } = F, root = document.documentElement, SY = F.say;
  const W = {
    fr: { code: 'Code-barres', add: 'À ajouter', buy: 'Prix d’achat', shelf: 'En rayon', stock: '{n} en stock', done: 'Terminé', gone: 'Supprimer « {n} » ?', name: 'Nom de l’article', sub: 'Nom de la sous-catégorie', fill: 'À compléter', rest: 'Autres actions', tu: 'Taille unique', tag: 'Imprimer l’étiquette', worth: 'Marchandise reçue, {n}', counted: 'Kiwi {a}, compté {b}' },
    en: { code: 'Barcode', add: 'To add', buy: 'Cost', shelf: 'On the shelf', stock: '{n} in stock', done: 'Done', gone: 'Delete “{n}”?', name: 'Item name', sub: 'Subcategory name', fill: 'To be filled in', rest: 'More actions', tu: 'One size', tag: 'Print the label', worth: 'Goods received, {n}', counted: 'Kiwi {a}, counted {b}' },
    ar: { code: 'الرمز الشريطي', add: 'للإضافة', buy: 'ثمن الشراء', shelf: 'في الرف', stock: '{n} في المخزون', done: 'تم', gone: 'حذف «{n}»؟', name: 'اسم السلعة', sub: 'اسم الفئة الفرعية', fill: 'يجب ملؤه', rest: 'إجراءات أخرى', tu: 'مقاس واحد', tag: 'طباعة الملصق', worth: 'السلع المستلمة، {n}', counted: 'Kiwi {a}، المحسوب {b}' }
  }, w = (k, v) => { let t = (W[root.lang] || W.fr)[k]; for (const q of Object.keys(v || {})) t = t.replace(`{${q}}`, v[q]); return t; };
  const cm = () => (root.lang === 'ar' ? '، ' : ', '), low = (t) => t.charAt(0).toLowerCase() + t.slice(1), all = (k) => ({ fr: W.fr[k], en: W.en[k], ar: W.ar[k] }), $ = (s, r) => r.querySelector(s), calm = matchMedia('(prefers-reduced-motion: reduce)'), hand = matchMedia('(hover:hover)');
  const told = (e, v) => { e.value = v; for (const n of ['input', 'change']) e.dispatchEvent(new Event(n, { bubbles: true })); }, nudge = (q, d, lo = 0) => { const b = document.createElement('button'); b.onclick = () => told(q, String(Math.max(lo, (parseInt(q.value, 10) || 0) + d))); return b; };
  /* a number stays with its word */ const tie = (t) => t.replace(/(\d) (?=\S)/g, '$1\u00a0');
  /* 6,4 MAD is written 6,40 */ const cents = (t) => t.replace(/(\d)[.,](\d\d?)(?!\d)/, (m, a, b) => a + (root.lang === 'en' ? '.' : ',') + b.padEnd(2, '0'));
  /* a stock and what it becomes: « 9 › 10 en stock » */
  const flow = (t) => { const m = /^(-?[\d\s\u00a0\u202f]+?)\s*(?:[→←]\s*(-?[\d\s\u00a0\u202f]+?))?\s*([^\d\s].*)$/.exec(t.trim()); return m ? `<b>${esc(m[1])}${m[2] ? `<i>›</i>${esc(m[2])}` : ''}</b><small>${esc(m[3])}</small>` : `<b>${esc(t)}</b>`; };
  const ib = (b, n, c = '') => `<button type="button" class="fm-ib${b.as.no ? ' no' : ''}${c}" data-b="${n}" aria-label="${esc(b.as.t)}"${b.as.off ? ' disabled' : ''}>${b.as.ic}</button>`;

  F.kinds({
    /* a name and its quantity: one less, one more, or written. btns: less, more, what else can be done to the line (n of them are short cuts, under it) */
    tally: (x) => { const B = x.btns, z = B.length - (x.n || 0); return box(x, 'fm-ty wide' + (x.pic != null ? ' pc' : '') + (!x.to && z < 3 && x.pic == null ? ' sh' : ''), `<div>${x.pic != null ? `<i class="p">${x.pic}</i>` : ''}<span class="n"><b>${esc(x.label)}</b>${x.sub ? `<small>${SY(x.sub)}</small>` : ''}</span><span class="to">${x.to || ''}</span><span class="pm">${ib(B[0], 0)}<input data-i type="text" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="0" aria-label="${esc(x.say || x.label)}">${ib(B[1], 1)}</span><span class="en">${B.slice(2, z).map((b, i) => ib(b, i + 2)).join('')}</span></div><p class="ch">${B.slice(z).map((b, i) => `<button type="button" data-b="${z + i}">${esc(b.as.t)}</button>`).join('')}</p>${under(x)}`); }
  });
  const nil = (e, a) => ({ k: 'own', id: 'mk-nil', el: e, cls: 'wide fm-nl', html: `<i>${a.mi('barcode_scanner')}</i><b>${esc(a.tx(a.$('b', e)))}</b>${a.$('p', e) ? `<p>${esc(a.tx(a.$('p', e)))}</p>` : ''}` });

  /* ═════ the card of an article ═════ */
  const typed = (d, a) => a.$$('[data-kbs-in]', d).some((i) => i.value.trim());
  function face(d, a) { const b = a.$('[data-action="bqx-prod-edit"],[data-bqs-section]', d), id = b && (b.dataset.arg || b.dataset.bqsSection), im = id && $(`.bqx-row[data-arg="${CSS.escape(id)}"] img,.bqx-card[data-arg="${CSS.escape(id)}"] img`, document), n = a.tx(a.$('h3', d)); return im ? `<img src="${esc(im.getAttribute('src'))}" alt=""${im.matches('.bqx-till') ? ' class="c"' : ''}>` : esc([...n.trim()][0] || ''); }
  const cell = (r, n) => r.cells[n], when = (t) => { const m = /^(\d\d)\/(\d\d)\/(\d\d) (\d\d:\d\d)$/.exec(t); return m ? `${F.said('day', `20${m[3]}-${m[2]}-${m[1]}`)}${cm()}${m[4]}` : t; };
  /* one size, or the only one there is */
  function size(e, q, name, sub, have, more, a) {
    const S = a.$$('[data-kbs-step]', e), at = (d) => S.find((b) => b.dataset.kbsStep === d && b.dataset.kbsFor === q.dataset.kbsIn);
    return { k: 'tally', el: q, all: true, label: name, say: q.getAttribute('aria-label').replace(' · ', cm()), sub, to: have ? flow(a.tx(have)) : '', err: q.getAttribute('aria-invalid') === 'true' ? w('fill') : '', btns: [K.btn(at('-1'), at('-1').getAttribute('aria-label').replace(' · ', cm()), a.ic('minus')), K.btn(at('1'), at('1').getAttribute('aria-label').replace(' · ', cm()), a.ic('plus')), ...more.filter(Boolean).map((b) => K.btn(b, b.matches('.kbs-del') ? b.getAttribute('aria-label') : a.tx(b), a.mi(b.matches('.kbs-del') ? 'delete' : 'barcode_scanner'), { no: b.matches('.kbs-del') }))] };
  }
  const MORE = [
    ['.bqs-sec', (e, a) => {
      const O = a.$$('[data-bqs-offer]', e), g = a.$('[data-bqs-gap]', e), add = { ...a.press(a.$('[data-bqs-add]', e)), ic: a.mi('local_shipping') }; if (O.length < 2) return add;
      return [{ k: 'head', el: e, t: a.tx(a.$('h4', e)) }, { k: 'rows', el: O[0], rows: O.map((o) => ({ t: a.tx(a.$('.bqs-n', o)), s: [[...a.$$('.bqs-badge', o), a.$('.bqs-sub', o)].filter(Boolean).map((x, i) => (i ? low(a.tx(x)) : a.tx(x))).join(cm())].filter(Boolean), end: cents(a.tx(a.$('.bqs-v', o))) })) }, g && { k: 'text', el: g, t: a.tx(g, 'button') }, g && a.press(a.$('button', g)), add].filter(Boolean); }],
    /* where the stock comes from: the last movements, one line each */
    ['.mzs-hist', (e, a) => {
      const R = a.$$('tbody tr', e).filter((r) => r.cells.length > 6), go = a.$('[data-action="bqx-prod-movements"]', e); if (!R.length) return a.$('table', e) ? null : undefined;
      return [{ k: 'head', el: e, t: a.tx(a.$('h4', e)) }, { k: 'own', id: 'mk-moves', el: a.$('table', e), cls: 'wide fm-mv', html: `<ul>${R.slice(0, 5).map((r) => { const v = a.tx(cell(r, 0)), q = a.tx(cell(r, 3)), f = a.tx(cell(r, 4)).split(/[→←]/).map((x) => x.trim()), no = (t) => !t || /^[·–-]$/.test(t), who = a.tx(cell(r, 5)), src = a.tx(cell(r, 6)), note = cell(r, 7) ? a.tx(cell(r, 7)) : ''; return `<li><span><b>${esc([a.tx(cell(r, 2)), /^(TU|unique)$/i.test(v) || no(v) ? '' : v].filter(Boolean).join(cm()))}</b><small>${SY([when(a.tx(cell(r, 1))), no(who) ? '' : who, no(src) ? '' : low(src), no(note) ? '' : note].filter(Boolean).join(cm()))}</small></span><em class="${/^[−-]/.test(q) ? 'dn' : ''}"><bdi dir="ltr">${esc(q)}</bdi>${f.length === 2 ? `<small>${esc(f[0])}<i>›</i>${esc(f[1])}</small>` : ''}</em></li>`; }).join('')}</ul>` }, go && { ...a.press(go), ic: a.mi('history') }].filter(Boolean); }]];
  F.add('[data-kbs]', { w: 640, sky: true, face, on: [
    ['[data-kbs-top]', (e, a) => {
      const d = e.closest('.kiwi-modal'), R = a.$$('dl>div', e).map((r) => { const v = a.$('dd', r), no = v.matches('.is-none'); return [a.tx(a.$('dt', r)), no ? w('fill') : a.tx(v, 'button'), no ? 'miss' : '']; }), H = a.$$('.kbs-colhead span', d), one = a.$$('.kbs-row', d), O = a.$$('[data-bqs-offer]', d);
      /* one supplier: what the article is bought for is said with the rest, and says by what it is sold */ if (O.length === 1) R.push([w('buy'), cents(a.tx(a.$('.bqs-v', O[0])))]); else if (one.length === 1 && H[0] && R.length) R.push([a.tx(H[0]), a.tx(a.$('.kbs-size', one[0]))]);
      return R.length ? { k: 'facts', el: e, rows: R } : null; }],
    ['.kbs-top', (e, a) => { const d = e.closest('.kiwi-modal'), n = a.$('[data-kbs-count]', e), L = a.$$('.kbs-top>span:not([data-kbs-count])', d).map((x) => ({ k: 'text', el: x, t: a.tx(x) })); if (n && (typed(d, a) || L.length && !a.$('.is-restock', d))) L.push({ k: 'text', el: n, t: a.tx(n), near: true, err: n.matches('.is-over') }); return L; }],
    ['.kbs-colhead', () => null],
    ['.kbs-row', (e, a) => {
      const q = a.$('[data-kbs-in]', e), c = a.$('.kbs-code code', e), n = a.$('.kbs-code .kbs-pending', e), bc = a.$('[data-kbs-bc]', e), only = e.parentElement.children.length === 1, code = c ? `${w('code')} ${a.tx(c)}` : n ? a.tx(n) : ''; if (!q) return { k: 'rows', el: e, rows: [{ t: a.tx(a.$('.kbs-size', e)), s: [code].filter(Boolean), end: a.tx(a.$('.kbs-have', e) || e) }] };
      return [size(e, q, only ? w('add') : a.tx(a.$('.kbs-size', e)), code, a.$('.kbs-have', e), [a.$('[data-kbs-reg]', e), a.$('[data-kbs-del]', e)], a), bc && { ...a.field(bc), wide: true }].filter(Boolean); }],
    /* sizes and colours: one colour after the other, its sizes under it */
    ['.kbm-scroll', (e, a) => { const H = a.$$('thead th', e).slice(1), T = a.$$('tbody tr', e); return H.flatMap((h, n) => { const L = T.flatMap((r) => { const c = r.cells[n + 1], q = c && a.$('[data-kbs-in]', c), bc = c && a.$('[data-kbs-bc]', c), k = c && a.$('.kbm-code', c); return q ? [size(c, q, a.tx(r.cells[0], '.kbm-sd'), k ? `${w('code')} ${a.tx(k)}` : '', a.$('[data-kbs-have]', c), [a.$('[data-kbs-reg]', c), a.$('[data-kbs-del]', c)], a), bc && { ...a.field(bc), wide: true }] : []; }).filter(Boolean); return L.length ? [{ k: 'head', el: h, t: a.tx(h, '.kbm-dig,small') }, ...L] : []; }); }],
    ['.kbm-key', () => null],
    ['.kbs-more', (e, a) => ({ ...a.press(a.$('button', e)), ic: a.mi('add') })],
    ['[data-kbs-msg]', (e, a) => ({ k: 'text', el: e, t: a.tx(e), near: e.matches('.is-err'), err: e.matches('.is-err') })],
    ['.kbs-acts', (e, a) => a.$$('button', e).map((b) => ({ ...a.press(b), ic: b.matches('[data-kbs-print],[data-kbs-print-all]') ? a.mi('print') : '' }))],
    ...MORE],
    /* a quantity has been written: the black button keeps it. Otherwise it opens what can be changed; what else can be done is said above */
    feet(foot, L, d, a) {
      const I = { 'bqx-stock-fix': 'tune', 'bqx-prod-del': 'delete' }, take = (s) => { const i = L.findIndex((x) => x.k === 'act' && x.el.matches(s)); return i < 0 ? null : L.splice(i, 1)[0]; }, save = take('[data-kbs-save]'), force = take('[data-kbs-force]'), edit = foot.find((x) => x.el.dataset.action === 'bqx-prod-edit'), rest = foot.filter((x) => x !== edit), at = L.findIndex((x) => x.k === 'act' && x.el.matches('[data-kbs-print]'));
      const fix = rest.find((x) => x.el.dataset.action === 'bqx-stock-fix'); rest.forEach((x) => { if (I[x.el.dataset.action]) x.ic = a.mi(I[x.el.dataset.action]); }); if (fix && at >= 0) { rest.splice(rest.indexOf(fix), 1); L.splice(at + 1, 0, fix); } if (edit) { L.push(...rest); rest.length = 0; }
      return save && (typed(d, a) || !edit) ? [...rest, force, save].filter(Boolean) : [...rest, edit].filter(Boolean);
    }, main: '[data-kbs-save],[data-action="bqx-prod-edit"]' });
  /* the other trades: every size and colour with its stock, kept as soon as it is written. What is rarer is behind one button */
  F.add('.bqx-sheet', { w: 680, sky: true, face, main: '[data-action="bqx-prod-edit"]', on: [
    ['.bqx-sh-sum', (e, a) => ({ k: 'stats', el: e, rows: a.$$('.bqx-sh-c', e).map((c) => [a.tx(a.$('.bqx-sh-l', c)), a.tx(a.$('.bqx-sh-v', c)), tie(a.tx(a.$('.bqx-sh-s', c)).replace(/ · /g, cm()))]) })],
    ['.bqx-sh-head', (e, a) => [{ k: 'head', id: 'bv-h', el: e, t: a.tx(a.$('h4', e), 'span') }, { k: 'acts', id: 'bv-f', el: a.$('button', e), list: [a.$('button', e), ...a.$$('.bqx-sh-foot button', e.closest('.bqx-sheet'))].map((b) => ({ ...a.press(b), ic: a.mi({ 'bqx-stock-fix': 'tune', 'bqx-prod-print': 'print', 'bqx-var-gen-all': 'barcode_scanner' }[b.dataset.action] || 'add') })) }]],
    ['.bqx-vlist', (e, a) => {
      const G = new Map(); for (const r of a.$$('.bqx-vr', e)) { const b = a.$('.bqx-cbtn', r), n = a.tx(b), t = a.$('.bqx-csrc', r), k = n + '|' + (t ? a.tx(t) : ''); if (!G.has(k)) G.set(k, { n, t: t ? a.tx(t) : '', c: (a.$('.kc-sw', b) || { style: {} }).style.backgroundColor || '', L: [] }); G.get(k).L.push(r); }
      return [...G.entries()].flatMap(([k, g]) => [G.size > 1 || g.t ? { k: 'own', id: 'bv-' + k, el: a.$('.bqx-csrc,.bqx-cbtn span', g.L[0]), cls: 'wide fm-dy', html: `<h4>${g.c ? `<i style="background:${esc(g.c)}"></i>` : ''}${esc(g.n)}${g.t ? `<small>${esc(g.t)}</small>` : ''}</h4>` } : null, ...g.L.map((r) => {
        const q = a.$('input', r), [m, p] = a.$$('.bqx-stk button', r), c = a.$('.bqx-bc-code', r), er = a.$('.bqx-vr-err', r), more = document.createElement('button'), A = [a.$('.bqx-cbtn', r), ...a.$$('.bqx-vact button', r)];
        more.onclick = () => window.KiwiSkyPop.menu(F.twin(r), A.slice(1).concat(A[0]).map((b) => ({ label: b === A[0] || b.matches('.is-del') ? b.title : b.dataset.action === 'bqx-var-print' ? w('tag') : a.tx(b), icon: a.mi({ 'bqx-var-print': 'print', 'bqx-var-reg': 'barcode_scanner', 'bqx-var-del': 'delete', 'bqx-var-gen': 'add' }[b.dataset.action] || 'edit'), danger: b.matches('.is-del'), onClick: () => b.click() })).sort((x, y) => !!x.danger - !!y.danger));
        return { k: 'tally', id: 'bv-' + r.dataset.vid, el: q, all: true, label: /^TU$/i.test(a.tx(a.$('.bqx-vr-size', r))) ? w('tu') : a.tx(a.$('.bqx-vr-size', r)), say: q.getAttribute('aria-label').replace(' · ', cm()), sub: c ? `${w('code')} ${a.tx(c)}` : a.$('.bqx-nocode', r) ? a.tx(a.$('.bqx-nocode', r)) : '', to: r.matches('.is-out') ? `<small>${esc(a.tx(a.$('.bqx-vr-out', r)))}</small>` : '', err: er && !er.hidden ? a.tx(er) : '', btns: [K.btn(m, F.w('less'), a.ic('minus'), { off: m.disabled }), K.btn(p, F.w('more'), a.ic('plus')), K.btn(more, w('rest'), a.mi('more_horiz'))] }; })]).filter(Boolean); }],
    ['.bqx-vempty', (e, a) => ({ k: 'text', el: e, t: a.tx(e) })],
    ['.bqx-sh-foot', () => null],
    ...MORE],
    feet(foot, L, d, a) { const del = foot.find((x) => x.el.dataset.action === 'bqx-prod-del'), edit = foot.find((x) => x.el.dataset.action === 'bqx-prod-edit'); if (!edit) return foot; if (del) L.push({ ...del, ic: a.mi('delete') }); return foot.filter((x) => x === edit); } });
  /* what an article is, its colour, its labels: a colour is seen and named; a number has its two buttons at its sides */
  const dot = (b) => { const m = b.dataset.kcPattern, c = b.style.backgroundColor; return `<i class="dt" style="background:${m === 'multi' ? 'conic-gradient(#e5484d,#f2c230,#2e7d46,#2f6fde,#8e4ec6,#e5484d)' : m === 'clear' ? 'linear-gradient(135deg,var(--sh-sep) 50%,var(--sh) 50%)' : esc(c)}"></i>`; };
  const MAKE = [
    ['.kc-picker', (e, a) => {
      const P = a.$('[data-kc-pop]', e), more = a.$('[data-kc-more]', e), up = P && !P.hidden, [well, , name] = up ? a.$$('input', P) : [];
      return [{ k: 'choice', id: 'kc-' + e.dataset.kcPicker, shape: 'chips', el: e, label: '', opts: [...a.$$('.kc-sw', e).filter((b) => b !== more).map((b) => ({ el: b, t: b.getAttribute('aria-label'), on: b.getAttribute('aria-checked') === 'true', ic: dot(b) })), more && { el: more, t: more.title, on: up, ic: a.mi('add') }].filter(Boolean) },
        ...(up ? [{ ...a.field(well), label: well.getAttribute('aria-label') }, { ...a.field(name), label: name.getAttribute('aria-label') }, a.press(a.$('[data-kc-apply]', P))] : [])]; }],
    ['.bqx-sh-step', (e, a) => { const q = a.$('input', e), [m, p] = a.$$('button', e), f = e.closest('.bqx-pf-f'), l = a.$('.bqx-pf-l', f), n = a.$('[data-bqx-copies-total]', f), r = a.$('.bqx-pf-err', f); return { k: 'tally', el: q, all: true, label: l ? a.tx(l) : '', sub: n ? a.tx(n) : '', err: r && !r.hidden ? a.tx(r) : '', btns: [K.btn(m, F.w('less'), a.ic('minus')), K.btn(p, F.w('more'), a.ic('plus'))] }; }],
    ['[data-bqx-copies-total]', () => null], /* what it means left empty is said once, under it */ ['[data-bqx-vsize]', (e, a) => ({ ...a.field(e), hint: '', wide: true })]];
  F.add('.bqx-color-edit', { w: 560, on: [...MAKE, ['.bqx-color-head', () => null]] });
  F.add('.bqx-pf', { w: 660, on: MAKE, lead: '[data-bqx-name]', ask: { fr: 'Nom du produit', en: 'Product name', ar: 'اسم المنتج' }, drop: '.bqx-pf-pn,.bqx-pf-pm,.bqx-pf-pp' });
  /* the shelf says something else than Kiwi: what is really there is written */
  F.add('.ksc', { w: 560, on: [
    ['.ksc-row', (e, a) => { const q = a.$('input', e), now = a.$('[data-ksc-now]', e), only = e.parentElement.querySelectorAll('.ksc-row').length === 1; return { k: 'tally', el: q, all: true, label: only ? w('shelf') : a.tx(a.$('b', e)), sub: [only ? '' : a.$$('small', e).map((x) => a.tx(x)).join(cm()), a.tx(now)].filter(Boolean).join(cm()), err: q.getAttribute('aria-invalid') === 'true' ? w('fill') : '', btns: [K.btn(nudge(q, -1), F.w('less'), a.ic('minus')), K.btn(nudge(q, 1), F.w('more'), a.ic('plus'))] }; }],
    ['[data-ksc-msg]', (e, a) => (a.tx(e) ? { k: 'text', el: e, t: a.tx(e), near: true, err: true } : null)],
    ['[data-ksc-zero]', (e, a) => (e.closest('.ksc').querySelectorAll('.ksc-row').length === 1 ? null : a.press(e))]] });
  F.add('.bqs-dlg', { w: 520, wide: 'input,select' });
  /* before an article, a selection, an aisle goes away: what goes with it, in one breath. The button says it is for good */
  const lone = (d) => !!$('[data-action="bqx-prod-del-ok"]', d); F.add('.kx-warn-box', { w: 500, title: (d, a) => (lone(d) && a.$('.tag', d) ? w('gone', { n: a.tx(a.$('.tag', d)) }) : a.tx(a.$('h3', d))), sub: (d, a) => { const p = a.$('.kiwi-modal-head p', d); return lone(d) || !p ? '' : a.tx(p); }, on: [['.kx-warn-box', (e, a) => ({ k: 'text', el: e, t: a.$$('li', e).map((x) => a.tx(x)).join(' ') })]] });
  F.add('[data-mkd-sub]', { w: 520, lead: '#mkd-sn', ask: all('sub'), on: [['.mkd-subs', (e, a) => ({ k: 'acts', el: e, list: a.$$('button', e).map((b) => ({ ...a.press(b), ic: a.mi('add') })) })]] });

  /* ═════ a delivery, a count ═════ */
  const pic = (e, a) => { const i = a.$('img', e); return i ? `<img src="${esc(i.getAttribute('src'))}" alt="">` : `<b>${esc(a.tx(e))}</b>`; }, looks = (d) => { const h = $('[data-mks-hits]', d); return !!h && !h.hidden; };
  const none = ['.mks-head,.mks-find,.mks-from,.mks-foot,.mks-list,.mks-empty', () => null], note = ['[data-mks-say]', (e, a) => ({ k: 'text', el: e, t: a.tx(e), near: true, err: e.matches('.is-bad') })];
  /* Enter goes to the next thing to write; after the last one, back to the scanner */
  function keys(host, end) { if (host.__mk) return; host.__mk = 1; host.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !e.target.matches('[data-i]')) return; const L = [...host.querySelectorAll('[data-i]')].filter((q) => !q.disabled), i = L.indexOf(e.target), n = end ? L[0] : L[i + 1]; if (n && n !== e.target) setTimeout(() => { if (n.isConnected && document.activeElement === e.target || end) { const m = n.isConnected ? n : host.querySelector('[data-i]'); if (m) { m.focus({ preventScroll: true }); m.select(); } } }, 40); }); }

  /* a code nobody knows: it may be an article that is there already */
  F.add('[data-mks-attach]', { w: 600, lead: '[data-mks-attach]', main: '.none', base: '.mks-form-a', title: (d, a) => a.tx(a.$('[data-mks-attach]', d).closest('label')), sub: (d, a) => { const c = a.$('.mks-form-h code', d); return c ? `${w('code')} ${a.tx(c)}` : ''; }, on: [none, note, ['.mks-form-h', () => null],
    ['.mks-att', (e, a) => { const L = a.$$('button', e); return L.length ? K.go(L.map((b) => ({ el: b, t: a.tx(a.$('b', b)), s: a.tx(a.$('small', b)).replace(' · ', cm()) })), { id: 'mk-att', find: false }) : null; }]] });
  /* or a new one: its name, how it is sold, its price */
  F.add('[data-mks-form]', { w: 620, lead: '[data-mks-f=name]', ask: all('name'), main: '.mks-form-a [type=submit]', base: '.mks-form-a', stay: '[data-mks-toattach]', title: (d, a) => a.tx(a.$('.mks-form-h b', d)), sub: (d, a) => { const c = a.$('.mks-form-h code', d), n = a.tx(a.$('[data-mks-note]', d)); return c ? `${a.tx(c)}${cm()}${low(n)}` : n; }, on: [none, note, ['.mks-form-h', () => null],
    ['.mks-by', (e, a) => ({ ...a.group(e), label: e.getAttribute('aria-label') })],
    /* what it sells for, what it is bought for: side by side, one under the other on a phone */
    ['.mks-f:has([data-mks-f=price])', (e, a) => ({ k: 'set', id: 'mk-pr', el: e, cols: 'repeat(2,minmax(0,1fr))', cp: 'minmax(0,1fr)', list: ['price', 'cost'].map((n) => a.$(`[data-mks-f=${n}]`, e.closest('[data-mks-form]'))).filter(Boolean).map((q) => ({ ...a.field(q), id: 'mk-' + q.dataset.mksF, label: a.tx(a.$('span', q.closest('.mks-f')), 'small'), hint: '', unit: 'MAD', err: q.getAttribute('aria-invalid') === 'true' ? w('fill') : '' })) })],
    ['.mks-f:has([data-mks-f=cost])', () => null],
    ['.mks-f:has([data-mks-f=qty])', (e, a) => { const q = a.$('input', e); return { k: 'tally', el: q, all: true, label: a.tx(a.$('span', e)), btns: [K.btn(nudge(q, -1), F.w('less'), a.ic('minus')), K.btn(nudge(q, 1), F.w('more'), a.ic('plus'))] }; }],
    ['[data-mks-warn]', (e, a) => ({ k: 'text', el: e, t: a.tx(e), near: true, err: e.matches('.is-bad') })]],
    /* the name was found: what is left to write is the price */
    live(host, d, V) { keys(host); const m = $('.fm-t [data-i]', host), n = $('[data-mks-f=name]', d), p = $('[data-mks-f=price]', d), had = V.mkName; V.mkName = n ? n.value : ''; if (n && had === '' && n.value && document.activeElement === m && m.value === n.value && !host.__hand) { const q = [...host.querySelectorAll('[data-i]')][1]; if (q && p && !p.value) q.focus({ preventScroll: true }); } if (!host.__h) { host.__h = 1; host.addEventListener('beforeinput', (e) => { if (e.target === m) host.__hand = 1; }); } } });
  /* what is kept */
  F.add('[data-mks-again]', { w: 560, sky: true, main: '.is-main', base: '.mks-foot', face: (d, a) => a.ic('tick'), title: (d, a) => a.tx(a.$('.mks-empty b', d)).replace(/ · /g, cm()), on: [['.mks-head,.mks-find,.mks-from', () => null], note,
    ['.mks-empty', (e, a) => [a.$('.mks-due', e) && { k: 'sum', el: a.$('.mks-due', e), v: a.tx(a.$('strong', e)), t: w('worth', { n: a.tx(a.$('.mks-due span', e)).split(' · ').slice(1).join(' · ') }) }, ...a.$$('p:not(.mks-due)', e).map((p) => ({ k: 'text', el: p, t: a.tx(p) }))].filter(Boolean)],
    ['.mks-foot', (e, a) => a.$$('button', e).map((b) => (b.matches('[data-mks-close]') ? { k: 'act', el: b, t: w('done'), ic: '' } : a.press(b)))]] });
  /* a count: what differs, before the stock takes it */
  F.add('[data-mks-apply]', { w: 580, main: '[data-mks-apply]', base: '.mks-foot', title: (d, a) => a.tx(a.$('.mks-gaps>b,.mks-empty>b', d)), sub: (d, a) => { const p = a.$('.mks-gaps>p', d); return p ? a.tx(p) : ''; }, on: [['.mks-head,.mks-find,.mks-from,.mks-empty', () => null], note,
    ['.mks-gaps', (e, a) => ({ k: 'own', id: 'mk-gaps', el: e, cls: 'wide fm-mv', html: `<ul>${a.$$('tbody tr', e).map((r) => `<li><span><b>${esc(a.tx(r.cells[0]))}</b><small>${esc(w('counted', { a: a.tx(r.cells[1]), b: a.tx(r.cells[2]) }))}</small></span><em class="${r.cells[3].matches('.is-down') ? 'dn' : ''}"><bdi dir="ltr">${esc(a.tx(r.cells[3]))}</bdi></em></li>`).join('')}</ul>` })]] });
  /* the list: what has been scanned, the last one first */
  F.add('.mks', { w: 760, way: -1, lead: '[data-mks-find]', main: '[data-mks-go]', base: '.mks-foot', on: [/* good news is in the list already */ ['[data-mks-say]', (e, a) => (e.matches('.is-bad') ? note[1](e, a) : null)],
    ['.mks-head', (e, a) => ({ ...a.group(a.$('.mks-seg', e)), label: '' })],
    ['.mks-find', (e, a) => {
      const q = a.$('[data-mks-find]', e), h = a.$('[data-mks-hits]', e), c = a.$('[data-mks-cam]', e), up = looks(e), L = up ? a.$$('button', h) : [], p = up && a.$('p', h);
      return [a.field(q), L.length ? K.go(L.map((b) => (b.matches('[data-mks-new]') ? { el: b, t: a.tx(b), ic: a.mi('add'), now: true } : { el: b, t: a.tx(a.$('.mks-n b', b)), s: a.tx(a.$('.mks-n small', b)).replace(' · ', cm()), end: w('stock', { n: a.tx(b.lastElementChild) }), ic: pic(a.$('.mks-pic', b), a), now: true })), { id: 'mk-hits', find: false, cls: 'ch' }) : null, p && { k: 'text', id: 'mk-no', el: p, t: a.tx(p) }, c && { k: 'act', el: c, t: c.getAttribute('aria-label'), ic: a.mi('photo_camera') }].filter(Boolean); }],
    ['.mks-from', (e, a) => a.walk(e).map((x) => (e.querySelector('[data-msf-box]:not([hidden])') ? x : { ...x, wide: true }))],
    ['.mks-empty', nil],
    ['.mks-row', (e, a) => {
      const v = e.dataset.mksV, q = a.$('[data-mks-qty]', e), [m, p] = a.$$('.mks-step button', e), del = a.$('[data-mks-del]', e), ed = a.$('[data-mks-edit]', e), C = a.$$('.mks-chips button', e), z = a.$('.mks-whole', e), to = a.$('[data-mks-to]', e), E = a.$('.mks-ed:has([data-mks-e])', e), dl = a.$('[data-mks-dlc]', e), un = a.$('[data-mks-until]', e), g = a.$('i', to), b = a.$('b', to), em = a.$('em', b), n0 = em ? a.tx(b, 'em').trim() : a.tx(b);
      return [{ k: 'tally', id: 'mk-' + v, el: q, all: true, n: C.length, pic: pic(a.$('.mks-pic', e), a), label: a.tx(a.$('.mks-n b', e)), say: q.getAttribute('aria-label').replace(' · ', cm()), sub: [a.tx(a.$('.mks-n small', e), 'button').replace(/ · /g, cm()), dl && dl.dataset.mksDlc && !un ? low(a.tx(dl)) : ''].filter(Boolean).join(cm()), hint: z ? a.tx(z) : '',
        to: `<b>${esc(em ? n0.replace(/\s(kg|L)$/, '') : n0)}${em ? `<i>›</i>${esc(a.tx(em))}` : ''}${g ? `<u class="${g.matches('.is-down') ? 'dn' : ''}"><bdi dir="ltr">${esc(a.tx(g))}</bdi></u>` : ''}</b><small>${esc(a.tx(a.$('small', to)))}</small>`,
        btns: [K.btn(m, m.getAttribute('aria-label'), a.ic('minus')), K.btn(p, p.getAttribute('aria-label'), a.ic('plus')), ed && K.btn(ed, a.tx(ed), a.mi('edit')), dl && K.btn(dl, a.tx(dl), a.mi('calendar_month')), K.btn(del, del.getAttribute('aria-label'), a.mi('delete')), ...C.map((c) => K.btn(c, a.tx(c), ''))].filter(Boolean) },
      E && { k: 'set', id: 'mke-' + v, el: E, cols: 'repeat(2,minmax(0,1fr))', cp: 'minmax(0,1fr)', list: a.$$('input', E).map((i) => ({ ...a.field(i), id: `mk${i.dataset.mksE}-${v}`, unit: 'MAD', hint: '' })) },
      un && { ...a.field(un), id: 'mku-' + v, label: a.tx(a.$('span', un.closest('.mks-f'))), hint: '', unit: '' }].filter(Boolean); }],
    ['.mks-foot', (e, a) => { const s = a.$('.mks-sum', e), n = s && a.$('b', s), c = a.$('[data-mks-clear]', e); return [n && { k: 'text', el: s, t: [a.tx(n), a.tx(s, 'b,button')].filter(Boolean).join(cm()), near: true }, c && { ...a.press(c), no: !!c.dataset.sure }, a.press(a.$('[data-mks-go]', e))].filter(Boolean); }]],
    /* while one looks for an article, only what is found is there */
    order: (L, d) => (looks(d) ? L.filter((x) => /^mk-(hits|no)$/.test(x.id) || x.el.matches('[data-mks-find]')) : L),
    esc(V) { const q = $('[data-mks-find]', V.dlg); if (!q || !q.value) return false; told(q, ''); const m = $('.fm-t [data-i]', V.host); if (m) { m.value = ''; m.focus({ preventScroll: true }); } F.sync(); return true; },
    live(host, d, V) {
      keys(host, true); const f = $('[data-mks-find]', d), m = $('.fm-t [data-i]', host), G = $('.fm-g', host), up = looks(d), top = $('.mks-row', d), was = V.mk, act = document.activeElement; if (m && f && !f.value && m.value) m.value = '';
      /* the window keeps its height while one looks */ if (!up) { G.style.minHeight = ''; V.mkH = G.offsetHeight; } else if (V.mkH) G.style.minHeight = V.mkH + 'px';
      const now = V.mk = { v: top && top.dataset.mksV, q: top ? $('[data-mks-qty]', top).value : '', up }, c = top && $('.fm-ty', host), i = c && $('[data-i]', c); if (!was) return;
      /* what has just been scanned is seen; what is weighed asks for its weight */
      if (c && !up && (now.v !== was.v || now.q !== was.q && act !== i)) { if (!calm.matches && c.firstElementChild.animate) c.firstElementChild.animate([{ backgroundColor: 'color-mix(in srgb,var(--ac) 26%,var(--sh-fill))' }, { backgroundColor: 'var(--sh-fill)' }], { duration: 700, easing: 'ease-out' }); if (now.v !== was.v && now.q === '0') { i.focus({ preventScroll: true }); i.select(); return; } }
      if (hand.matches && m && was.up && !up && (act === document.body || act === m)) m.focus({ preventScroll: true });
    } });
})();
