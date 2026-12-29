/* Kiwi · the windows of money, people and reports, drawn for the living sky (form.js). Inert unless <html data-sky>.
 * One line each: what is the headline, how wide it is, what is said another way. Their words are the page's own. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm; if (!F) return;
  /* an expense: the amount, then what for */
  F.add('.xp-sheet', { w: 620, lead: '[name=amount]' });
  /* a cheque or a bill of exchange */
  F.add('[data-cq-new]', { w: 600, lead: '[name=amount]' });
  F.add('[data-cq-slip]', { w: 620, on: [['.cq-total', (e, a) => ({ k: 'own', el: e, cls: 'fm-sum wide', html: `<b>${a.esc(a.tx(a.$('[data-cq-sum]', e)))}</b><small>${a.esc(a.tx(a.$('[data-cq-count]', e)))}</small>` })]] });
  F.add('.cq-sheet', { w: 580, sky: true, tag: true, drop: '.cq-top', main: '.cq-acts .atlas,.cq-acts button',
    art: (d, V, a) => { const t = a.tx(a.$('.cq-big', d)), m = /^(.*\d)\s*(\D*)$/.exec(t) || [0, t, ''], u = a.$('.cq-due', d), l = u && a.$('small', u), g = a.$('.kpg-badge', d); return `<div class="fm-big"><b>${a.esc(m[1].replace(/[,.]00$/, ''))}<small>${a.esc(m[2])}</small></b><p>${a.esc([g && a.tx(g), u && a.tx(a.$('b', u)).toLowerCase()].filter(Boolean).join(', '))}${l ? `<small>${a.esc(a.tx(l))}</small>` : ''}</p></div>`; } });
  /* what becomes of it, or what was written wrong */
  F.add('.cq-form', { w: 560, tag: true });
  /* a customer: their name is the headline */
  F.add('#cdn-name', { w: 600, lead: '#cdn-name', ask: { fr: 'Nom du client', en: 'Customer’s name', ar: 'اسم العميل' } });
  /* the reports that leave as a file */
  F.add('.kdx-list', { w: 660, order: (L) => { /* the month's file is another road: last */ const i = L.findIndex((x) => x.k === 'act' && x.el.matches('[data-kdx-month]')); if (i >= 0) L.push(...L.splice(i, 1)); return L; } });
  F.add('[data-kmr-month]', { w: 640 });
  /* the owner's money: what they put in or took back, then every line of it, the last one first */
  F.add('.cp', { w: 620, lead: '[name=amount]', main: '.cp-go', on: [
    ['.cp-sum', (e, a) => ({ k: 'stats', el: e, rows: a.$$(':scope>div', e).map((q) => [a.tx(a.$('span', q)), a.tx(a.$('b', q))]) })],
    ['.cp-it', (e, a) => ({ k: 'took', el: e, t: `${a.tx(a.$('.t b', e))}, ${a.tx(a.$('.a', e))}`, s: a.tx(a.$('.t span', e)).replace(/\s·\s/g, ', '), btns: a.$$('.x button', e).map((b) => { const ask = b.classList.contains('sure'), del = b.dataset.cp === 'delete'; return F.kit.btn(b, del && !ask ? '' : a.tx(b), del && !ask ? a.mi('delete') : '', { a: del && !ask ? b.getAttribute('aria-label') : '' }); }) })]] });
})();
