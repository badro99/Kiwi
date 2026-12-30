/* Kiwi · a question asked by Kiwi itself, where today's page opens the browser's own grey box.
 *
 *   Kiwi.ask('Retirer ce calendrier ? Les séjours restent.', { yes, no, danger }) → true or false
 *   Kiwi.ask('Nom du tarif principal', { value: 'Détail', yes })                   → the new text, or null
 *
 * The first sentence is the title, what follows from it stands beneath (or { t } is the title and all of the
 * words stand beneath). Closing the window in any way means no. It is a window like the others: form.js draws
 * it, it grows out of the button that was pressed, and it lies over an open window without closing it. */
(function () {
  'use strict';
  const K = window.Kiwi, root = document.documentElement; if (!K || !K.modal || !root.dataset.sky) return;
  const W = { fr: ['Confirmer', 'Annuler', 'Retirer', 'Nouveau nom'], en: ['Confirm', 'Cancel', 'Remove', 'New name'], ar: ['تأكيد', 'إلغاء', 'حذف', 'الاسم الجديد'] };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function cut(text, t) {
    const s = String(text).trim(); if (t) return [t, s];
    const m = /^([^?؟]*?[^?؟\s]\s*[?؟]|[^.]+\.)\s+([\s\S]+)$/.exec(s); return m ? [m[1], m[2]] : [s, ''];
  }
  K.ask = (text, o = {}) => new Promise((done) => {
    const w = W[root.lang] || W.fr, D = window.KiwiSkyDrawing, [t, more] = cut(text, o.t && D ? D.plain(o.t.split(' · ').join(D.CM)) : o.t), typed = o.value !== undefined;
    const m = K.modal({ title: t, width: 460, body: (more ? `<p>${esc(more)}</p>` : '') + (typed ? `<input type="text" data-kq-value aria-label="${esc(w[3])}" maxlength="80" value="${esc(o.value)}">` : ''),
      foot: `<button type="button" class="kb ghost" data-dismiss${o.no ? ' data-kq-no' : ''}>${esc(o.no || w[1])}</button><button type="button" class="kb ${o.danger ? 'danger' : 'atlas'}" data-kq-yes>${esc(o.yes || w[o.danger ? 2 : 0])}</button>` });
    const f = m.el.querySelector('[data-kq-value]'), no = typed ? null : false, M = new MutationObserver(() => { if (m.el.style.pointerEvents === 'none' && !m.el.classList.contains('in')) end(no); });
    function end(v) { M.disconnect(); done(v); }
    m.el.querySelector('[data-kq-yes]').onclick = () => { end(f ? f.value : true); m.close(); };
    M.observe(m.el, { attributes: true, attributeFilter: ['class', 'style'] });
  });
})();
