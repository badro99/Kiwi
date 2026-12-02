/* Hôtel · pose la carte « Taxe de séjour » (tourist-tax-card.js) sur la page
 * Réception d'un vrai hôtel, juste après le contrôle réception.
 *
 * Même chemin que reception-shift-mount.js : la page est dessinée par
 * assets/hotel/views.js, dont la découpe est prouvée octet par octet
 * (tools/hotel-split-test.mjs), donc on ne l'édite pas ; on regarde la page
 * arriver et on glisse la carte après .hx-audit. La démo garde sa propre page. */
(() => {
  'use strict';
  if (typeof document === 'undefined' || document.__hxTaxMount) return;
  document.__hxTaxMount = true;
  const real = () => { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } };
  let loading = null;
  const load = () => (loading = loading || import('./tourist-tax-card.js?v=1'));
  function place() {
    if (!real()) return;
    document.querySelectorAll('.hx-page > .hx-audit').forEach((audit) => {
      const pageEl = audit.parentElement;
      if (!pageEl || pageEl.querySelector(':scope > [data-hx-tax]')) return;
      const host = document.createElement('div');
      host.setAttribute('data-hx-tax', '');
      audit.after(host);
      load().then((m) => m.mount(host)).catch(() => { host.remove(); loading = null; });
    });
  }
  const touches = (r) => [...r.addedNodes].some((n) => n.nodeType === 1 && !n.closest('[data-hx-tax]')
    && (n.matches('.hx-page, .hx-audit') || !!n.querySelector('.hx-audit')));
  new MutationObserver((records) => { if (records.some(touches)) place(); })
    .observe(document.documentElement, { childList: true, subtree: true });
  place();
})();
