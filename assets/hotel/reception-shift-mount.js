/* Hôtel · pose la carte « Poste de réception » (reception-shift.js) en haut de
 * la page Réception d'un vrai hôtel, au-dessus du contrôle réception.
 *
 * La page est dessinée par assets/hotel/views.js (cuReceptionBody), dont la
 * découpe est prouvée octet par octet (tools/hotel-split-test.mjs) : on ne
 * l'édite pas. On regarde la page arriver, comme kpi-fold.js, et on glisse la
 * carte dans .hx-page, devant .hx-audit (le bloc propre à la réception). La
 * page se redessine : la carte est remontée, le module garde son état. */
(() => {
  'use strict';
  if (typeof document === 'undefined' || document.__hxShiftMount) return;
  document.__hxShiftMount = true;
  let loading = null;
  const load = () => (loading = loading || import('./reception-shift.js?v=1'));
  function place() {
    document.querySelectorAll('.hx-page > .hx-audit').forEach((audit) => {
      const pageEl = audit.parentElement;
      if (!pageEl || pageEl.querySelector(':scope > [data-hx-shift]')) return;
      const host = document.createElement('div');
      host.setAttribute('data-hx-shift', '');
      pageEl.insertBefore(host, audit);
      load().then((m) => m.mount(host)).catch(() => { host.remove(); loading = null; });
    });
  }
  const touches = (r) => [...r.addedNodes].some((n) => n.nodeType === 1 && !n.closest('[data-hx-shift]')
    && (n.matches('.hx-page, .hx-audit') || !!n.querySelector('.hx-audit')));
  new MutationObserver((records) => { if (records.some(touches)) place(); })
    .observe(document.documentElement, { childList: true, subtree: true });
  place();
})();
