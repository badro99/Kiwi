/* Kiwi · the windows of the stock, drawn for the living sky (form.js, form-kit.js). Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  /* the tools: four places to go */
  const TOOL = { 'stock-scan-invoice': 'document_scanner', 'stock-count-sheet': 'print', 'stock-physical-count': 'checklist', 'stock-import-list': 'upload' };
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
  F.add('[data-m86-dish]', { w: 640, main: '[data-m86-apply]', title: (d, a) => a.tx(a.$('h1,h2,h3', d)).replace(/\s*:[^:]*$/, '').replace(/^Plus de (?=[aeiouyhâàéèêîôœ])/i, 'Plus d’') });
  F.add('.st-if', { w: 660, lead: '[data-stock-add-name]', ask: { fr: 'Nom de l’article', en: 'Item name', ar: 'اسم المادة' } });
  /* a supplier */
  F.add('form.sp-form', { w: 620, lead: '[name=name]', ask: { fr: 'Nom du fournisseur', en: 'Supplier’s name', ar: 'اسم المورد' } });
  /* an order: what is lowest comes first */
  F.add('[data-pick-item]', { w: 560, on: [['div:has(> [data-pick-item])', (e, a) => K.go(a.$$('[data-pick-item]', e).map((b) => { const [n, s] = a.$$('span', b); return { el: b, t: a.tx(n), end: s ? a.tx(s) : '' }; }))]] });
  F.add('[data-stock-qo-qty]', { w: 560, on: [
    ['.st-qo-qty', (e, a) => ({ k: 'step', el: a.$('input', e), label: a.tx(a.$('label', e.parentElement)), unit: a.tx(a.$('span', e)), btns: a.$$('button', e) })],
    ['.st-mb-field:has(.st-qo-qty)', (e, a) => a.walk(e).filter((x) => x.k === 'step')], ['.st-mb-field:has([data-stock-qo-sup])', (e, a) => ({ ...a.field(a.$('select', e), a.$('label', e)), wide: true })],
    ['.st-qo-summary', (e, a) => ({ k: 'sum', el: e, v: a.tx(a.$('.v', e)), t: a.tx(a.$('.l', e)).replace(/^\p{Lu}+\s\p{Lu}+/u, (m) => cap(m.toLowerCase())) })]] });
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
  const nice = (t) => t.replace(/\s·\s/g, ', ').replace(/^[·\s,]+|[·\s,]+$/g, '');
  const PRICE = { fr: 'Prix sur 30 jours', en: 'Prices over 30 days', ar: 'الأسعار خلال 30 يومًا' };
  F.add('.catalog-supplier-actions', { w: 640, sky: true, face: (d, a) => K.face(a.tx(a.$('h1,h2,h3', d))), main: '[data-catalog-profile=stock-edit-supplier]', on: [
    ['.st-md-stats', (e, a) => ({ k: 'stats', el: e, rows: a.$$('.st-md-stat', e).map((q) => { const v = a.tx(a.$('.v', q)); return [/%/.test(v) ? PRICE[document.documentElement.lang] || PRICE.fr : a.tx(a.$('.l', q)), v]; }).filter((r) => /\d/.test(r[1])) })],
    ['.st-md-section', (e, a) => { const h = a.$('.st-md-section-t', e), p = a.$('p', e), L = a.$$('.st-md-list-row', e), o = a.$('.rmw-empty', e), out = [{ k: 'head', el: h, t: a.tx(h) }]; if (p && nice(a.tx(p))) out.push({ k: 'text', el: p, t: nice(a.tx(p)) }); if (L.length) out.push({ k: 'rows', el: L[0].parentElement, rows: L.map((r) => ({ t: a.tx(a.$('.n', r)) || a.tx(a.$('.d', r)), s: a.tx(a.$('.n', r)) ? [a.tx(a.$('.d', r))] : [], end: a.tx(a.$('.v', r)) })) }); if (o) out.push({ k: 'text', el: o, t: a.tx(o) }); return out; }]] });
})();
