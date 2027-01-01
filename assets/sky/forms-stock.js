/* Kiwi · the windows of the stock, drawn for the living sky (form.js, form-kit.js). Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const nice = (t) => t.replace(/\s·\s/g, ', ').replace(/^[·\s,]+|[·\s,]+$/g, '');
  const nm = (t) => (window.KiwiSkyWords ? window.KiwiSkyWords(t) : t), win = (e) => e.closest('.kiwi-modal,.kiwi-drawer,[role=dialog]'), kept = (e) => !!win(e).querySelector('[data-stock-detail-move]');
  /* the tools: four places to go */
  const TOOL = { 'stock-scan-invoice': 'document_scanner', 'stock-count-sheet': 'print', 'stock-physical-count': 'checklist', 'stock-import-list': 'upload', 'stock-supplier-ranking': 'bar_chart' };
  /* what may be done with a dish or with the sections: each action has its own picture, a group its name, and the dish its price and its state */
  const tile = (e) => (/material\/([\w-]+)\.svg/.exec(e ? e.getAttribute('style') || '' : '') || [])[1];
  F.add('.rmw-sheet', { w: 480, sub: (d, a) => { const h = a.$('.rmw-sheet-facts', d); return h ? [...h.children].map((x) => (x.matches('.rmw-chip') ? a.tx(x).replace(/^./, (m) => m.toLowerCase()) : a.tx(x))).filter(Boolean).join(', ') : ''; }, on: [
    ['.rmw-sheet-hero', () => null], ['.rmw-sheet-label', (e, a) => ({ k: 'head', el: e, t: a.tx(e) })],
    ['.rmw-sheet-group', (e, a) => K.go(a.$$('button', e).map((b) => ({ el: b, t: a.tx(a.$('.rmw-sheet-text', b)), ic: a.mi(tile(a.$('.rmw-ico', b)) || 'menu'), no: b.matches('.danger'), now: !a.$('.rmw-sheet-go', b) })))]] });
  F.add('.catalog-sheet', { w: 480, on: [['.catalog-sheet', (e, a) => K.go(a.$$('button', e).map((b) => ({ el: b, t: a.tx(b), ic: a.mi(TOOL[b.dataset.catalogStock] || 'chevron_right') })))]] });
  /* what a supplier brought: one card per item received */
  F.add('[data-stock-receive-rows]', { w: 640, main: '[data-stock-scan-confirm]', on: [
    ['.st-notice', (e, a) => ({ k: 'text', el: e, t: a.tx(e) })],
    ['table:has([data-stock-receive-rows])', (e, a) => { const T = a.$$('th', e).map((t) => a.tx(t)); return a.$$('[data-stock-receive-row]', e).map((r) => { const q = (s) => a.$(s, r), it = q('[data-stock-receive-item]'), up = q('[data-stock-receive-update-cost]'), ref = a.tx(q('[data-stock-receive-ref-cost]')), bd = a.tx(q('[data-stock-receive-badge]')), rm = q('[data-stock-receive-remove]'), dlc = q('[data-stock-receive-dlc]'), known = /\d/.test(ref) || bd;
      return { k: 'card', el: r, btns: rm ? [K.btn(rm, rm.getAttribute('aria-label'), a.ic('minus'))] : [], list: [{ ...a.field(it), k: 'pick', label: T[0] || '' }, { ...a.field(q('[data-stock-receive-qty]')), label: T[1] || '', span: 2 }, { ...a.field(q('[data-stock-receive-cost]')), label: (T[2] || '').replace(/\s*MAD$/, ''), unit: 'MAD', span: 2 }, { ...a.field(dlc), v: F.said('day', dlc.value), label: (T[3] || '').replace(/\s*\(.*\)$/, ''), span: 2 }, known ? { k: 'switch', el: up, on: up.checked, label: a.tx(up.parentElement), hint: [bd, /\d/.test(ref) ? `${T[4]} ${ref}` : ''].filter(Boolean).join(', ') } : null].filter(Boolean) }; }); }],
    ['.st-inv-foot', (e, a) => ({ k: 'sum', el: e, v: a.tx(a.$('b', e)), t: a.tx(a.$('span', e)) })]] });
  /* a delivery note or an invoice, photographed */
  F.add('[data-stock-scan-stage]', { w: 560, stay: '[data-stock-scan-stage] *', on: [
    ['[data-stock-dropzone]', (e, a) => ({ k: 'drop', el: e, ic: a.mi('document_scanner'), t: a.tx(a.$('.st-dropzone-t', e)), s: a.tx(a.$('.st-dropzone-s', e)), btns: a.$$('.st-dropzone-acts button', e).filter(a.live).map((b) => K.btn(b, a.tx(b), b.matches('[data-stock-pick-cam]') ? a.mi('photo_camera') : a.mi('attach_file'))) })],
    ['[data-stock-scan-manual]', (e, a) => ({ k: 'act', el: e, t: a.tx(e), ic: a.mi('edit') })]] });
  /* a new item: its name first */
  /* an ingredient is missing: the dishes that wait for it, the ones whose recipe needs it already chosen */
  F.add('[data-m86-dish]', { w: 640, main: '[data-m86-apply]', title: (d, a) => a.tx(a.$('h1,h2,h3', d)).replace(/\s*:[^:]*$/, '').replace(/^(Plus de |Out of |نفد )(.+)$/, (m, p, n) => p + nm(n)).replace(/^Plus de (?=[aeiouyhâàéèêîôœ])/i, 'Plus d’') });
  F.add('.st-if', { w: 660, lead: '[data-stock-add-name]', ask: { fr: 'Nom de l’article', en: 'Item name', ar: 'اسم المادة' } });
  /* what went in or out, by hand; another supplier for the same item */
  F.add('[data-stock-move-qty]', { w: 560, main: '[data-stock-move-save]', title: (d, a) => { const [m, n] = a.tx(a.$('h1,h2,h3', d)).split(' · '); return n ? `${m}${document.documentElement.lang === 'ar' ? '، ' : ', '}${nm(n)}` : m; }, on: [['.st-mb-field:has([data-stock-move-qty])', (e, a) => ({ ...a.field(a.$('[data-stock-move-qty]', e)), label: a.tx(a.$('label', e)).replace(/\s*\(.*\)$/, ''), wide: true })]] });
  F.add('[data-stock-backup-sup]', { w: 520 });
  const GONE = { fr: 'Si vous la supprimez, ses articles ({n}) iront dans', en: 'If you delete it, its items ({n}) will go to', ar: 'إذا حذفتها، تنتقل موادها ({n}) إلى' };
  /* a category: its name first, then what becomes of its items if it goes */
  F.add('[data-stock-cat-rename]', { w: 520, lead: '[data-stock-cat-rename]', ask: { fr: 'Nom de la catégorie', en: 'Category name', ar: 'اسم الفئة' }, base: '.kiwi-modal-body', main: '[data-stock-cat-rename-confirm]', on: [
    ['.st-mb-field:has([data-stock-cat-replacement])', (e, a) => ({ ...a.field(a.$('select', e), a.$('label', e)), label: (GONE[document.documentElement.lang] || GONE.fr).replace('{n}', (/\d+/.exec(a.tx(a.$('label', e))) || [''])[0]), wide: true })]] });
  /* a supplier: how long one has to pay, and right under it any other number of days */
  const OTHER = { fr: 'Ou un autre nombre de jours', en: 'Or another number of days', ar: 'أو عدد آخر من الأيام' };
  const NAMED = { fr: 'Nom du fournisseur', en: 'Supplier’s name', ar: 'اسم المورد' }, DUE = { fr: ['À payer le', 'Date de la facture'], en: ['To pay on', 'Date of the bill'], ar: ['تاريخ الأداء', 'تاريخ الفاتورة'] };
  F.add('form.sp-form', { w: 620, lead: '[name=name],[name=amount]', ask: (x) => x.el.name === 'name' && NAMED, order: (L) => {
    const is = (x, n) => x.el && x.el.name === n, due = L.find((x) => is(x, 'due'));
    /* a bill has two dates: each says which one it is. What one rarely needs comes last */
    if (due) { const w = DUE[document.documentElement.lang] || DUE.fr, day = L.find((x) => is(x, 'date')), note = L.find((x) => is(x, 'note')), old = L.find((x) => is(x, 'opening')), say = L.filter((x) => x.k === 'text'), rest = L.filter((x) => ![due, day, note, old, ...say].includes(x)); return [...rest, { ...due, label: w[0] }, day && { ...day, label: w[1] }, note && { ...note, wide: true }, old, ...say].filter(Boolean); }
    const days = L.find((x) => is(x, 'termsDays')), at = L.findIndex((x) => x.k === 'choice'); if (!days || at < 0) return L;
    const R = L.filter((x) => x !== days).map((x) => (is(x, 'ice') ? { ...x, wide: true } : x)); R.splice(at + 1, 0, { ...days, wide: true, label: OTHER[document.documentElement.lang] || OTHER.fr }); return R;
  } });
  /* articles without a supplier: a search only when there are enough of them to look for one, and each choice under its own name */
  const TAG = { fr: ['Catégorie', 'Fournisseur'], en: ['Category', 'Supplier'], ar: ['الفئة', 'المورد'] }, tagW = (i) => (TAG[document.documentElement.lang] || TAG.fr)[i];
  F.add('.sr-tag', { w: 580, on: [
    ['.sr-filters', (e, a) => (a.$$('[data-sr-item]', e.parentElement).length < 8 ? null : [a.field(a.$('input', e)), { ...a.field(a.$('select', e)), label: tagW(0) }])],
    ['.sr-all', (e, a) => (a.$$('[data-sr-item]', e.parentElement).length < 2 ? null : a.field(a.$('input', e)))],
    ['[data-sr-sup]', (e, a) => ({ ...a.field(e), label: tagW(1), wide: true, ...(e.value ? {} : { v: '' }) })]] });
  /* an order: what is lowest comes first */
  F.add('[data-pick-item]', { w: 560, on: [['div:has(> [data-pick-item])', (e, a) => K.go(a.$$('[data-pick-item]', e).map((b) => { const [n, s] = a.$$('span', b); return { el: b, t: a.tx(n), end: s ? a.tx(s) : '' }; }))]] });
  F.add('[data-stock-qo-qty]', { w: 560, on: [
    ['.st-qo-qty', (e, a) => ({ k: 'step', el: a.$('input', e), label: a.tx(a.$('label', e.parentElement)), unit: a.tx(a.$('span', e)), btns: a.$$('button', e) })],
    ['.st-mb-field:has(.st-qo-qty)', (e, a) => a.walk(e).filter((x) => x.k === 'step')], ['.st-mb-field:has([data-stock-qo-sup])', (e, a) => ({ ...a.field(a.$('select', e), a.$('label', e)), wide: true })],
    ['.st-qo-summary', (e, a) => ({ k: 'sum', el: e, v: a.tx(a.$('.v', e)), t: a.tx(a.$('.l', e)).replace(/^\p{Lu}+\s\p{Lu}+/u, (m) => cap(m.toLowerCase())) })]] });
  /* the orders awaited on a day: what each one waits for is beside it */
  F.add('[data-or-act=new]', { w: 520, main: '[data-or-act=new]', sub: (d, a) => cap(a.tx(a.$('.kiwi-modal-head p', d))), on: [
    ['.st-or-day', (e, a) => { const b = a.$('button', e), [n, v] = a.$$('b', e); return { k: 'took', el: e, t: nm(a.tx(n)), s: [a.tx(v), nice(a.tx(a.$('small', e)))].filter(Boolean).join(', '), btns: [K.btn(b, a.tx(b))] }; }]] });
  /* an order corrected, or what has arrived of it: one card per article */
  F.add('[data-po-qty]', { w: 600, main: '[data-po-go]', on: [
    ['.st-line', (e, a) => { const q = a.$('[data-po-qty]', e), p = a.$('[data-po-price]', e), S = a.tx(a.$('small', e)).split(/\s·\s/), raw = S.pop() || '', num = (v) => parseFloat(String(v).replace(/[^\d.,]/g, '').replace(',', '.')) || 0, /* « 3 pièces », « 1 pièce » : the word follows its figure */ word = (v) => (window.KiwiRestaurantStock && !(/[()]/.test(raw) && document.documentElement.lang === 'ar') ? window.KiwiRestaurantStock.text(v, raw).replace(/^[^\p{L}]+/u, '').replace(/[\u2066-\u2069]/g, '') : raw), bare = (t) => t.replace(/\s*\(.*\)$/, ''), pack = word(num(S[0] || q.value)), unit = bare(pack), name = nm(a.tx(a.$('b', e))).replace(/\s·\s/g, a.CM || ', '), st = { k: 'step', el: q, label: '', say: name, unit, unitOf: (v) => bare(word(num(v))), btns: a.$$('[data-po-step]', e) };
      /* what was asked for, in the pack it was asked in */
      const said = S[0] ? `${cap(S[0])}\u00a0${pack}` : pack === unit ? '' : cap(pack), until = a.$('[data-po-dlc]', e), L = p ? [{ ...st, span: 3 }, { ...a.field(p, p.parentElement), unit: 'MAD', span: 3 }] : [st];
      /* what does not keep: its last day, on the same line as what was ordered, for whoever has one to write */
      return until ? { k: 'card', cls: 'dt', el: e, label: name, list: [...L, { k: 'text', t: said, span: 3 }, { ...a.field(until, until.parentElement), label: a.tx(until.parentElement).replace(/\s*[(（].*$/, ''), span: 3 }] } : { k: 'card', el: e, label: name, hint: said, list: L }; }]] });
  /* what one day brings: who comes, at what time, for how much */
  F.add('.kiwi-modal-body > .st-md-list:has(> .st-md-list-row > .status-ok)', { w: 520, base: '.kiwi-modal-foot', on: [['.st-md-list', (e, a) => ({ k: 'rows', el: e, rows: a.$$('.st-md-list-row', e).map((r) => ({ t: a.tx(a.$('.n', r)), s: [a.tx(a.$('.d', r))].filter(Boolean), end: a.tx(a.$('.v', r)) })) })]] });
  /* a supplier, as the sales judge them */
  F.add('.sr-pro', { w: 700, sky: true, base: '.sr-sticky', main: '[data-sr-po]', drop: '.sr-pro-head,.sr-say', title: (d, a) => a.tx(a.$('.sr-name', d)), face: (d, a) => K.face(a.tx(a.$('.sr-name', d))), sub: (d, a) => [...a.$('.sr-pro-line', d).children].map((x) => a.tx(x).replace(/^[\s·]+/, '')).filter(Boolean).join(', '),
    art: (d, V, a) => { const s = a.$('.sr-say span', d), b = a.$('b', s); return `<div class="fm-score"><b>${a.esc(a.tx(a.$('.sr-ring b', d)))}<small>/ 100</small></b><p><strong>${a.esc(a.tx(b))}</strong> ${a.esc(a.tx(s, 'b'))}</p></div>`; }, on: [
      ['.sr-why', (e, a) => ({ k: 'bars', el: e, rows: a.$$('.sr-why-row', e).map((r) => { const s = r.children[0], v = a.tx(a.$('.val', s)).replace(/^[\s·]+/, ''), p = a.tx(a.$('.pts', r)), n = p.split('/').map((x) => parseFloat(x)); return { t: a.tx(s, '.val'), s: v, v: `${n[0]} / ${n[1]}`, p: n[0] / n[1] * 100 }; }) })],
      ['.sr-curve', (e, a) => { const X = a.$$('.sr-axis span', e); return [{ k: 'head', el: e, t: a.tx(a.$('h4', e)) }, { k: 'stats', el: a.$('.sr-curve-total', e), rows: [['', a.tx(a.$('.sr-curve-total', e))]] }, { k: 'curve', el: a.$('.sr-bars', e), L: a.$$('.sr-bars i', e).map((i) => parseFloat(i.style.height) || parseFloat(i.style.getPropertyValue('--h')) || 0), a: a.tx(X[0]), b: a.tx(X[X.length - 1]) }]; }],
      ['.sr-kpis', (e, a) => ({ k: 'facts', el: e, rows: a.$$('.sr-kpi', e).map((k) => [a.tx(a.$('.l', k)), a.tx(a.$('.v', k)).replace(/\s·\s/g, ', ')]) })],
      ['.sr-table', (e, a) => { const T = a.$$('thead th', e).map((t) => a.tx(t).toLowerCase()), S = a.$('[data-sr-total]', e), c = a.$('[data-sr-cost]', e); return [...a.$$('tbody tr', e).map((r) => { const C = [...r.children], p = a.$('.sr-pill', r); return K.line(a, a.$('input', r), a.tx(C[0], '.sr-pill'), { sub: [p && a.tx(p), `${a.tx(C[1])} ${T[1]}`, `${a.tx(C[4])} ${T[4]}`].filter(Boolean).join(', ') }); }), S ? { k: 'sum', el: S, v: a.tx(S).replace(/^.*?·\s*/, ''), t: c && a.tx(c) ? a.tx(c).replace(/^[\s·]+/, '') : a.tx(S).split(' · ')[0] } : null].filter(Boolean); }]] });
  /* a loss */
  F.add('.st-lf', { w: 600, on: [
    ['[data-lf-item]', (e, a) => { const q = a.$('[data-lf-find]', e), L = a.$$('[data-lf-id]', e).filter(a.live), t = a.$('.st-mb-label', e.closest('.st-lf-f')), err = a.$('.st-lf-err', e.closest('.st-lf-f')), bad = err && a.live(err) ? a.tx(err) : ''; if (!q) { const c = a.$('.st-lf-item', e), ch = c && a.$('[data-lf-change]', c); return ch ? { k: 'took', el: c, label: t ? a.tx(t) : '', t: a.tx(a.$('b', c)), s: a.tx(a.$('span', c)), btns: [K.btn(ch, a.tx(ch), '')] } : undefined; } return [{ k: 'field', el: q, type: 'text', wide: true, label: t ? a.tx(t) : '', err: bad }, L.length ? K.go(L.map((b) => ({ el: b, t: a.tx(a.$('b', b)), end: a.tx(a.$('span', b)) })), { el: a.$('[data-lf-list]', e), find: false }) : null].filter(Boolean); }],
    ['[data-lf-wrap=item]', (e, a) => a.walk(e).filter((x) => !(x.k === 'text' && a.$('.st-mb-label', e) === x.el))],
    ['[data-lf-wrap=qty]', (e, a) => { const s = a.$$('[data-lf-step]', e), q = a.$('[data-lf-qty]', e), after = a.$('[data-lf-after]', e), err = a.$('.st-lf-err', e), u = a.$('[data-lf-unit]', e); return { k: 'step', el: q, label: a.tx(a.$('.st-mb-label', e)), unit: u ? a.tx(u) : '', hint: after ? a.tx(after) : '', err: err && a.live(err) ? a.tx(err) : '', btns: s }; }]] });
  /* a count, blind or not: one line per item, the gap under its name */
  F.add('.st-pc-tbl', { w: 640, foot: true, on: [
    ['.st-pc-blindrow', (e, a) => ({ k: 'switch', el: a.$('input', e), on: a.$('input', e).checked, label: a.tx(a.$('b', e)), hint: cap(a.tx(e, 'b').replace(/^[\s·:]+/, '')) })],
    ['.st-pc-wrap', (e, a) => { const T = a.$$('th', e).map((t) => a.tx(t).toLowerCase()), blind = e.classList.contains('st-pc-blind'); return a.$$('tr[data-stock-pc-row]', e).map((r) => { const q = a.$('[data-pc-real]', r), v = a.tx(a.$('[data-pc-var]', r)), c = a.tx(a.$('[data-pc-cost-out]', r)), th = a.$('[data-pc-theo]', r); return K.line(a, q, a.tx(a.$('b', r)), { unit: q.dataset.pcUnit || '', sub: v && q.value ? [v, c].filter(Boolean).join(', ') : !blind && th ? `${a.tx(th)}, ${T[1] || ''}` : '', tone: /^[−-]/.test(v) ? 'neg' : '' }); }); }]] });
  /* what is known of an article or of a supplier: the figures first, then each part under its name */
  const SELL = { fr: 'Fournisseur', en: 'Supplier', ar: 'المورّد' };
  /* An item: how much is left and what it is worth, who sells it and at what price, what came in and went out. The sample
     shop has no such history: the prices and the rivals the shipped window makes up for it are not shown. */
  F.add('.st-md-2col', { w: 640, main: '[data-stock-reorder]', title: (d, a) => nm(a.tx(a.$('h1,h2,h3', d))), on: [
    ['.st-md-2col', (e, a) => { const [A, B] = [...e.children].map((c) => a.$$('.st-md-pair', c).map((p) => [a.tx(a.$('.l', p)), a.tx(a.$('.v', p))]).filter((r) => /\d/.test(r[1]))), big = A.filter((r, i) => !i || /MAD|درهم/.test(r[1]) && !/\//.test(r[1])).slice(0, 2), b = win(e).querySelector('[data-stock-reorder]'), D = window.KiwiStockOperatingDay, it = b && !kept(e) && D && D.catalogue().find((x) => String(x.id) === b.dataset.itemId), none = a.$('.st-notice.warn', e);
      return [{ k: 'stats', el: e.children[0], rows: big }, { k: 'facts', el: a.$('.st-md-pair', e), rows: A.filter((r) => !big.includes(r)).concat(it && it.supplier ? [[SELL[document.documentElement.lang] || SELL.fr, nice(it.supplier.replace(/\s·\s/g, ' '))]] : []) }, (B || []).length && !none ? { k: 'head', el: a.$('.st-md-col-t', e.children[1]), t: a.tx(a.$('.st-md-col-t', e.children[1])) } : null, (B || []).length && !none ? { k: 'facts', el: e.children[1], rows: B } : null].filter(Boolean); }],
    ['.st-notice.info:not(.st-src-gap)', (e, a) => { const b = a.$('button', e); return [{ k: 'text', el: e, t: nice(a.tx(a.$('div div', e) || e, 'button')) }, b && a.press(b, { ic: '' })].filter(Boolean); }],
    ['.st-md-section', (e, a) => { if (!kept(e)) return []; const h = a.$('.st-md-section-t', e), hs = h && a.$('span', h), out = [{ k: 'head', el: h, t: nice(a.tx(hs || h)) }], L = a.$$('.st-md-list-row', e), gap = a.$('.st-src-gap', e), add = a.$('[data-stock-add-backup-supplier]', e), sub = (r) => a.$$('.d,.st-src-sub,.status-ok,.status-warn,.st-src-badge', r).filter((x) => !x.closest('[data-src-pack]')).map((x) => nice(a.tx(x))).filter(Boolean);
      if (gap) { const b = a.$('button', gap); out.push({ k: 'text', el: a.$('span', gap), t: a.tx(a.$('span', gap)) }); if (b) out.push(a.press(b, { ic: '' })); }
      let R = []; const flush = () => { if (R.length) out.push({ k: 'rows', el: R[0].el, rows: R }); R = []; };
      L.forEach((r) => { const v = a.$('.v', r), n = a.$('.n,.st-src-link', r), undo = a.$('[data-action=stock-cancel-waste]', r), pack = a.$('[data-src-pack]', r), T = { el: r, t: nm(a.tx(n)), s: [[...new Set(sub(r))].map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(document.documentElement.lang === 'ar' ? '، ' : ', ')].filter(Boolean), end: a.tx(v, '.st-src-tail,.st-src-sub') }; if (undo) { flush(); out.push({ k: 'took', el: r, t: `${T.t}, ${T.end}`, s: T.s.join(', '), btns: [K.btn(undo, a.tx(undo), '')] }); } else R.push(T); if (pack) { flush(); out.push(...a.walk(pack)); } }); flush();
      if (!L.length) { const o = a.$('.st-md-list > div', e) || [...e.children].find((x) => x.matches('.st-src-sub')); if (o) out.push({ k: 'text', el: o, t: a.tx(o) }); } if (add) out.push(a.press(add, { ic: a.mi('add') })); return out; }]] });
  const PRICE = { fr: 'Prix sur 30 jours', en: 'Prices over 30 days', ar: 'الأسعار خلال 30 يومًا' };
  F.add('.catalog-supplier-actions', { w: 640, sky: true, face: (d, a) => K.face(a.tx(a.$('h1,h2,h3', d))), main: '[data-catalog-profile=stock-edit-supplier]', /* no number: nobody to call or to write to */ drop: '[data-phone=""]', on: [
    /* what it costs in a month is counted as on the page behind; « 0 » of what is not known, or that the sentence under it says, is not said */
    ['.st-md-stats', (e, a) => { const b = document.querySelector('.catalog-supplier-actions [data-supplier-id]'); let m = ''; document.dispatchEvent(new CustomEvent('kiwi:supplier-month', { detail: { id: b && b.dataset.supplierId, take: (v) => { m = v; } } })); const R = a.$$('.st-md-stat', e).map((q, i) => { const v = i ? a.tx(a.$('.v', q)) : m; return [/%/.test(v) ? PRICE[document.documentElement.lang] || PRICE.fr : a.tx(a.$('.l', q)), v]; }).filter((r) => /[1-9]/.test(r[1])); return R.length ? { k: 'stats', el: e, rows: R } : null; }],
    ['.st-md-section', (e, a) => { const h = a.$('.st-md-section-t', e), p = a.$('p', e), L = a.$$('.st-md-list-row', e), o = a.$('.rmw-empty', e), out = [{ k: 'head', el: h, t: a.tx(h) }]; if (p && nice(a.tx(p))) out.push({ k: 'text', el: p, t: nice(a.tx(p)) }); if (L.length) out.push({ k: 'rows', el: L[0].parentElement, rows: L.map((r) => ({ t: a.tx(a.$('.n', r)) || a.tx(a.$('.d', r)), s: a.tx(a.$('.n', r)) ? [a.tx(a.$('.d', r))] : [], end: a.tx(a.$('.v', r)) })) }); if (o) out.push({ k: 'text', el: o, t: a.tx(o) }); return out; }]] });
})();
